#!/usr/bin/env node
/**
 * Merge CLI — existing library + raw ingests -> proposed next library.
 *
 *   node scripts/ingest/merge.mjs --input Data/design-md-library.jsonl
 *     --raw Data/raw --out Data/design-md-library.next.jsonl
 *     --report Data/ingest-report.md [--limit N] [--debug]
 *
 * Never touches the canonical input. Dedupe joins on normalized website
 * domain, then image_url, then normalized gallery URL, then (only for
 * records without a website) exact normalized name. The higher-priority
 * record is kept; fields are unioned/filled from the other. New records get
 * sequential dmd_ IDs after the existing max, and the output is sorted by id.
 */
import { readFile, writeFile, mkdir, readdir } from 'node:fs/promises';
import path from 'node:path';
import { SCHEMA_FIELDS, splitList, isEmptyField } from './lib/record.mjs';
import { ensureClassified, classify } from './lib/classify.mjs';
import { normalizeDomain, normalizeText, slugify } from './lib/text.mjs';
import { PRIORITY } from './sources/registry.mjs';
import { GALLERY_DOMAINS, INDUSTRIES } from './lib/taxonomy.mjs';

function parseArgs(argv) {
  const opts = {
    input: 'Data/design-md-library.jsonl',
    raw: 'Data/raw',
    out: 'Data/design-md-library.next.jsonl',
    report: 'Data/ingest-report.md',
    limit: Infinity,
    debug: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => argv[++i];
    switch (arg) {
      case '--input': opts.input = next(); break;
      case '--raw': opts.raw = next(); break;
      case '--out': opts.out = next(); break;
      case '--report': opts.report = next(); break;
      case '--limit': opts.limit = Math.max(1, Number(next())); break;
      case '--debug': opts.debug = true; break;
      case '--help': case '-h':
        process.stdout.write('Usage: node scripts/ingest/merge.mjs [--input FILE] [--raw DIR] [--out FILE] [--report FILE] [--limit N] [--debug]\n');
        process.exit(0);
      default:
        throw new Error(`Unknown flag: ${arg}`);
    }
  }
  return opts;
}

async function readJsonl(file) {
  const raw = await readFile(file, 'utf8');
  const out = [];
  let lineNo = 0;
  for (const line of raw.split('\n')) {
    lineNo++;
    const trimmed = line.trim();
    if (!trimmed) continue;
    try {
      out.push(JSON.parse(trimmed));
    } catch (err) {
      process.stderr.write(`WARN: ${file} line ${lineNo} invalid JSON (${err.message}) — skipped\n`);
    }
  }
  return out;
}

/** Load every Data/raw/*.jsonl, skipping the cache subdirectory. */
async function readRawDir(dir) {
  let entries;
  try {
    entries = await readdir(dir, { withFileTypes: true });
  } catch {
    return [];
  }
  const files = entries
    .filter((e) => e.isFile() && e.name.endsWith('.jsonl') && e.name !== 'cache')
    .map((e) => path.join(dir, e.name))
    .sort();
  const records = [];
  for (const f of files) records.push(...await readJsonl(f));
  return records;
}

/** Dedupe-safe domain: '' when absent or a gallery's own domain. */
function siteDomain(rec) {
  const d = normalizeDomain(rec.website || '');
  if (!d || GALLERY_DOMAINS.has(d)) return '';
  return d;
}

/** Canonical url key: scheme+host+path, no query/hash, no trailing slash. */
function urlKey(rec) {
  if (!rec.url) return '';
  try {
    const u = new URL(rec.url);
    u.hash = '';
    u.search = '';
    return `${u.hostname.toLowerCase().replace(/^www\./, '')}${u.pathname.replace(/\/+$/, '')}`;
  } catch {
    return '';
  }
}

/** Join a dedupe candidate against an index bucket (array of records). */
function findDuplicate(rec, byDomain, byImage, byUrl, byName) {
  const d = siteDomain(rec);
  if (d && byDomain.has(d)) return { keeper: byDomain.get(d), rule: 'domain' };
  if (rec.image_url && byImage.has(rec.image_url)) return { keeper: byImage.get(rec.image_url), rule: 'image' };
  const uk = urlKey(rec);
  if (uk && byUrl.has(uk)) return { keeper: byUrl.get(uk), rule: 'url' };
  // Conservative name rule: only records without any website, identical
  // normalized names. Two different companies rarely share an exact name,
  // and without a domain there is nothing else to compare.
  if (!d) {
    const nk = normalizeText(rec.name);
    if (nk && byName.has(nk)) {
      const candidates = byName.get(nk).filter((k) => !siteDomain(k) && normalizeText(k.name) === nk);
      if (candidates.length) return { keeper: candidates[0], rule: 'name' };
    }
  }
  return null;
}

/** Merge donor into keeper (keeper has priority). Mutates keeper. */
function mergeInto(keeper, donor) {
  const listFields = ['tags', 'fonts', 'business_type', 'design_styles'];
  for (const field of listFields) {
    const union = [...new Set([...splitList(keeper[field], ';'), ...splitList(donor[field], ';')])];
    keeper[field] = union.join(';');
  }
  if ((keeper.description ?? '').length < (donor.description ?? '').length) {
    keeper.description = donor.description ?? '';
  }
  for (const field of SCHEMA_FIELDS) {
    if (listFields.includes(field) || field === 'description') continue;
    if (field === 'id' || field === 'source') continue;
    if (isEmptyField(keeper[field]) && !isEmptyField(donor[field])) keeper[field] = donor[field];
  }
  // sources: union of comma lists.
  const sources = [...new Set([...splitList(keeper.sources, ','), ...splitList(donor.sources, ',')])].filter(Boolean);
  if (sources.length) keeper.sources = sources.join(',');
  // alt_urls: append donor's url + alt_urls when unknown.
  const known = new Set([keeper.url, ...splitList(keeper.alt_urls, ',')].filter(Boolean));
  for (const u of [donor.url, ...splitList(donor.alt_urls, ',')].filter(Boolean)) {
    if (!known.has(u) && u !== keeper.url) {
      known.add(u);
      const list = splitList(keeper.alt_urls, ',');
      list.push(u);
      keeper.alt_urls = list.join(',');
    }
  }
  return keeper;
}

function csvEscape(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function distribution(records, field, splitter = ';') {
  const counts = new Map();
  for (const rec of records) {
    const tokens = splitList(rec[field] ?? '', splitter);
    if (!tokens.length) tokens.push('(empty)');
    for (const t of tokens) counts.set(t, (counts.get(t) ?? 0) + 1);
  }
  return [...counts.entries()].sort((a, b) => b[1] - a[1]);
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));

  // --- Load -------------------------------------------------------------
  const existing = await readJsonl(opts.input);
  const rawAll = await readRawDir(opts.raw);
  const raw = Number.isFinite(opts.limit) ? rawAll.slice(0, opts.limit) : rawAll;

  // --- Backfill classification on existing records ------------------------
  // Empty industry is the main gap in the original library. Derive it from
  // the curated business_type list first, then let the classifier fill only
  // the fields that are still empty (never overwrite curated values).
  let backfilled = 0;
  for (const rec of existing) {
    const before = [rec.industry, rec.business_type, rec.design_styles, rec.tags].join('|');
    rec.business_type = splitList(rec.business_type, /[,;]/).join(';');
    rec.design_styles = splitList(rec.design_styles, /[,;]/).join(';');
    if (!rec.industry && rec.business_type) {
      const token = splitList(rec.business_type, ';').find((t) => INDUSTRIES.includes(t));
      if (token) rec.industry = token;
    }
    if (!rec.business_type && rec.industry) rec.business_type = rec.industry;
    ensureClassified(rec, { debug: false });
    if ([rec.industry, rec.business_type, rec.design_styles, rec.tags].join('|') !== before) backfilled++;
  }

  // --- Classify new records ----------------------------------------------
  for (const rec of raw) {
    ensureClassified(rec, { debug: opts.debug });
    if (opts.debug) {
      const c = classify(rec);
      process.stderr.write(`DEBUG ${rec.id} industry=${c.industry} styles=${c.design_styles || '(none)'} theme=${c.theme || '(none)'} hits=${JSON.stringify(c.classification.industryScores)}\n`);
    }
  }

  // --- Merge with priority-ordered insertion -------------------------------
  // Strongest sources are indexed first so they claim the dedupe slots:
  // a later, weaker duplicate then merges INTO the stronger keeper instead
  // of the other way around. Existing library records always come first.
  const ordered = [...raw].sort((a, b) => (PRIORITY[a.source] ?? 99) - (PRIORITY[b.source] ?? 99));

  const all = [];
  const byDomain = new Map();
  const byImage = new Map();
  const byUrl = new Map();
  const byName = new Map();

  const index = (rec) => {
    const d = siteDomain(rec);
    if (d && !byDomain.has(d)) byDomain.set(d, rec);
    if (rec.image_url && !byImage.has(rec.image_url)) byImage.set(rec.image_url, rec);
    const uk = urlKey(rec);
    if (uk && !byUrl.has(uk)) byUrl.set(uk, rec);
    const nk = normalizeText(rec.name);
    if (nk) {
      if (!byName.has(nk)) byName.set(nk, []);
      byName.get(nk).push(rec);
    }
    all.push(rec);
  };

  let dupMerged = 0;
  let netNew = 0;
  const dupByRule = { domain: 0, image: 0, url: 0, name: 0 };

  for (const rec of existing) index(rec);

  for (const rec of ordered) {
    const dup = findDuplicate(rec, byDomain, byImage, byUrl, byName);
    if (dup) {
      // By insertion order, dup.keeper is always equal-or-higher priority
      // (library first, then strongest source first), so it stays the keeper.
      mergeInto(dup.keeper, rec);
      dupMerged++;
      dupByRule[dup.rule]++;
      continue;
    }
    rec.isNew = true;
    netNew++;
    index(rec);
  }

  // --- Assign final ids to new records --------------------------------------
  let maxId = 0;
  for (const rec of all) {
    const m = /^dmd_(\d+)$/.exec(String(rec.id ?? ''));
    if (m) maxId = Math.max(maxId, Number(m[1]));
  }
  const newRecords = all.filter((r) => r.isNew);
  newRecords.sort((a, b) =>
    (PRIORITY[a.source] ?? 99) - (PRIORITY[b.source] ?? 99) ||
    String(a.name).localeCompare(String(b.name)));
  let nextId = maxId;
  for (const rec of newRecords) {
    nextId++;
    rec.id = `dmd_${String(nextId).padStart(5, '0')}`;
  }

  // --- Emit -----------------------------------------------------------------
  const output = all.map((rec) => {
    const out = {};
    for (const field of SCHEMA_FIELDS) out[field] = rec[field] ?? '';
    if (out.slug === '' && out.name) out.slug = slugify(out.name);
    if (!out.sources && out.source) out.sources = out.source;
    return out;
  }).sort((a, b) => String(a.id).localeCompare(String(b.id)));

  await mkdir(path.dirname(opts.out), { recursive: true });
  await writeFile(opts.out, output.map((r) => JSON.stringify(r)).join('\n') + '\n', 'utf8');

  // CSV next to the JSONL, same column order as the existing CSV when present.
  const csvPath = opts.out.replace(/\.jsonl$/, '') + '.csv';
  let columns = SCHEMA_FIELDS;
  try {
    const csvHeader = (await readFile(path.join(path.dirname(opts.input), 'design-md-library.csv'), 'utf8')).split('\n')[0].trim();
    const parsed = csvHeader.split(',').map((c) => c.trim().replace(/^"|"$/g, ''));
    if (parsed.length >= SCHEMA_FIELDS.length - 2) columns = parsed;
  } catch {
    columns = SCHEMA_FIELDS; // fall back to canonical schema order
  }
  const csvRows = [columns.join(',')];
  for (const rec of output) csvRows.push(columns.map((c) => csvEscape(rec[c])).join(','));
  await writeFile(csvPath, csvRows.join('\n') + '\n', 'utf8');

  // --- Report ---------------------------------------------------------------
  const perSourceNew = distribution(newRecords, 'source', ',');
  const byIndustry = distribution(output, 'industry');
  const byStyle = distribution(output, 'design_styles');
  const byTheme = distribution(output, 'theme');
  const missingImage = output.filter((r) => !r.image_url).length;
  const missingName = output.filter((r) => !r.name).length;
  const samples = newRecords.slice(0, 5);

  const md = [
    '# Ingest merge report',
    '',
    `Generated: ${new Date().toISOString()}`,
    '',
    '## Totals',
    '',
    '| Metric | Value |',
    '| --- | --- |',
    `| Existing library records | ${existing.length} |`,
    `| Existing records backfilled | ${backfilled} |`,
    `| Raw records processed | ${raw.length} (from ${rawAll.length} available) |`,
    `| Merged duplicates | ${dupMerged} |`,
    `| Net new | ${netNew} |`,
    `| Final library size | ${output.length} |`,
    '',
    `Duplicate rules: domain ${dupByRule.domain}, image ${dupByRule.image}, url ${dupByRule.url}, name ${dupByRule.name}`,
    '',
    '## New records by source',
    '',
    '| Source | New |',
    '| --- | --- |',
    ...perSourceNew.map(([s, n]) => `| ${s} | ${n} |`),
    '',
    '## Industry distribution (final library)',
    '',
    '| Industry | Count |',
    '| --- | --- |',
    ...byIndustry.map(([t, n]) => `| ${t} | ${n} |`),
    '',
    '## Style distribution',
    '',
    '| Style | Count |',
    '| --- | --- |',
    ...byStyle.map(([t, n]) => `| ${t} | ${n} |`),
    '',
    '## Theme distribution',
    '',
    '| Theme | Count |',
    '| --- | --- |',
    ...byTheme.map(([t, n]) => `| ${t} | ${n} |`),
    '',
    '## Data quality',
    '',
    `- Missing image_url: ${missingImage}`,
    `- Missing name: ${missingName}`,
    '',
    '## Sample new records',
    '',
    '| Name | Industry | Styles | Theme | Image |',
    '| --- | --- | --- | --- | --- |',
    ...samples.map((r) => `| ${r.name || r.id} | ${r.industry} | ${r.design_styles || '—'} | ${r.theme || '—'} | ${r.image_url ? `${r.image_url.slice(0, 40)}…` : '(none)'} |`),
    '',
  ].join('\n');

  await mkdir(path.dirname(opts.report), { recursive: true });
  await writeFile(opts.report, md, 'utf8');

  // --- Console summary -------------------------------------------------------
  process.stdout.write(
    [
      `Existing: ${existing.length} | Raw: ${raw.length} | Merged dupes: ${dupMerged} | Net new: ${netNew} | Final: ${output.length}`,
      `Per-source new: ${perSourceNew.map(([s, n]) => `${s}=${n}`).join(', ') || '(none)'}`,
      `Top industries: ${byIndustry.slice(0, 8).map(([t, n]) => `${t}=${n}`).join(', ')}`,
      `Top styles: ${byStyle.slice(0, 8).map(([t, n]) => `${t}=${n}`).join(', ')}`,
      `Themes: ${byTheme.map(([t, n]) => `${t}=${n}`).join(', ')}`,
      `Missing image: ${missingImage} | Missing name: ${missingName}`,
      `Wrote ${opts.out} (${output.length} records) + ${csvPath}`,
      `Report: ${opts.report}`,
      '',
    ].join('\n'),
  );
}

main().catch((err) => {
  process.stderr.write(`merge.mjs: ${err.stack ?? err.message}\n`);
  process.exit(1);
});
