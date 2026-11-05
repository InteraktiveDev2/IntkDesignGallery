#!/usr/bin/env node
/**
 * Ingest CLI — scrapes design galleries into Data/raw/{source}.jsonl.
 *
 *   node scripts/ingest/run.mjs --source <source|all> [--limit N] [--pages N]
 *     [--enrich] [--out Data/raw] [--concurrency 4] [--dry-run]
 *     [--category-limit N] [--append] [--no-cache]
 *
 * Records are normalized to the library schema and classified before being
 * written. --dry-run prints the first 3 records as pretty JSON and writes
 * nothing. Safe to re-run: a full run overwrites the source file unless
 * --append is given.
 */
import { mkdir, writeFile, readFile } from 'node:fs/promises';
import path from 'node:path';
import { curlText, sleep } from './lib/http.mjs';
import { stripInternal } from './lib/record.mjs';
import { ensureClassified } from './lib/classify.mjs';
import { resolveSources } from './sources/registry.mjs';

function parseArgs(argv) {
  const opts = {
    source: 'all', limit: Infinity, pages: Infinity, enrich: false,
    out: 'Data/raw', concurrency: 4, dryRun: false, categoryLimit: 0,
    append: false, noCache: false,
  };
  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    const next = () => argv[++i];
    switch (arg) {
      case '--source': opts.source = next(); break;
      case '--limit': opts.limit = Math.max(1, Number(next())); break;
      case '--pages': opts.pages = Math.max(1, Number(next())); break;
      case '--enrich': opts.enrich = true; break;
      case '--out': opts.out = next(); break;
      case '--concurrency': opts.concurrency = Math.max(1, Number(next())); break;
      case '--dry-run': opts.dryRun = true; break;
      case '--category-limit': opts.categoryLimit = Math.max(0, Number(next())); break;
      case '--append': opts.append = true; break;
      case '--no-cache': opts.noCache = true; break;
      case '--help': case '-h':
        process.stdout.write('Usage: node scripts/ingest/run.mjs --source <source|all> [--limit N] [--pages N] [--enrich] [--out DIR] [--concurrency N] [--dry-run] [--category-limit N] [--append] [--no-cache]\n');
        process.exit(0);
      default:
        throw new Error(`Unknown flag: ${arg}`);
    }
  }
  if (Number.isNaN(opts.limit) || Number.isNaN(opts.pages) || Number.isNaN(opts.concurrency)) {
    throw new Error('--limit/--pages/--concurrency need a number');
  }
  return opts;
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const sources = resolveSources(opts.source);
  if (!sources.length) throw new Error(`No runnable sources for "${opts.source}" (disabled?)`);

  if (!opts.dryRun) await mkdir(opts.out, { recursive: true });

  let failures = 0;
  for (const source of sources) {
    const startedAt = Date.now();
    const cacheDir = path.join(opts.out, 'cache', source.key);
    const http = (url, o = {}) => curlText(url, { ...o, cacheDir, noCache: opts.noCache });
    const ctx = {
      http, cacheDir,
      limit: opts.limit, pages: opts.pages, enrich: opts.enrich,
      concurrency: opts.concurrency, categoryLimit: opts.categoryLimit,
      categories: true,
      log: (msg) => process.stderr.write(`  [${source.key}] ${msg}\n`),
    };

    const records = [];
    try {
      for await (const rec of source.run(ctx)) {
        ensureClassified(rec);
        records.push(rec);
        if (records.length >= opts.limit) break;
      }
    } catch (err) {
      failures++;
      process.stderr.write(`${source.key}: FAILED — ${err.message}\n`);
      if (sources.length === 1) process.exitCode = 1;
      continue;
    }

    const elapsed = ((Date.now() - startedAt) / 1000).toFixed(1);
    const missingImage = records.filter((r) => !r.image_url).length;
    const missingName = records.filter((r) => !r.name).length;

    if (opts.dryRun) {
      process.stdout.write(JSON.stringify(records.slice(0, 3).map(stripInternal), null, 2) + '\n');
      process.stderr.write(`${source.key}: dry-run ${records.length} records in ${elapsed}s\n`);
      continue;
    }

    const outPath = path.join(opts.out, `${source.key}.jsonl`);
    const cleaned = records.map(stripInternal);
    if (opts.append) {
      let existing = '';
      try { existing = await readFile(outPath, 'utf8'); } catch { /* first append */ }
      const prevCount = existing.trim() ? existing.trim().split('\n').filter(Boolean).length : 0;
      const renumbered = cleaned.map((r, i) => JSON.stringify({ ...r, id: `raw_${source.key}_${prevCount + i + 1}` }));
      const body = [existing.trimEnd(), ...renumbered].filter((s) => s !== '').join('\n') + '\n';
      await writeFile(outPath, body, 'utf8');
    } else {
      await writeFile(outPath, cleaned.length ? `${cleaned.map((r) => JSON.stringify(r)).join('\n')}\n` : '', 'utf8');
    }

    const sizeKb = (Buffer.byteLength(cleaned.map((r) => JSON.stringify(r)).join('\n')) / 1024).toFixed(1);
    process.stdout.write(
      `${source.key}: ${records.length} records -> ${outPath} (${sizeKb} KB, ${elapsed}s; missing-image ${missingImage}, missing-name ${missingName})\n`,
    );
    // Small courtesy gap between sources.
    await sleep(500);
  }
  if (failures && sources.length > 1) process.exitCode = 1;
}

main().catch((err) => {
  process.stderr.write(`run.mjs: ${err.stack ?? err.message}\n`);
  process.exit(1);
});
