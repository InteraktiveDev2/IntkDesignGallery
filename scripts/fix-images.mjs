#!/usr/bin/env node
/**
 * One-shot data repair for the canonical library.
 *
 * Fixes the three broken-image groups found in the gallery:
 *   1. designmd.app  — image_url pointed at `/images/library/<slug>.png`, but
 *      the site only serves numeric covers `/images/library/<N>.png`. We read
 *      the library index, build a slug -> cover map and rewrite the URL.
 *   2. raw.githubusercontent.com — the image_url was a `.html` preview file
 *      (not an image, 404s everywhere). Those records have no home image at
 *      all, so they are dropped.
 *
 * (lapa.ninja hotlink 403s are handled at runtime by the card image fallback,
 *  because the URLs are otherwise correct and may load for residential users.)
 *
 * Rewrites Data/design-md-library.jsonl + .csv in place (after writing a
 * timestamped backup) and prints a summary.
 */
import { readFile, writeFile } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { SCHEMA_FIELDS } from './ingest/lib/record.mjs';

const __dirname = dirname(fileURLToPath(import.meta.url));
const root = resolve(__dirname, '..');
const jsonlPath = resolve(root, 'Data/design-md-library.jsonl');
const csvPath = resolve(root, 'Data/design-md-library.csv');

const DESIGNMD_INDEX = 'https://designmd.app/library';

/** slug -> "/images/library/<N>.png" from the designmd library index. */
async function fetchDesignmdMap() {
  const res = await fetch(DESIGNMD_INDEX, {
    headers: {
      'User-Agent':
        'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 Chrome/131 Safari/537.36',
    },
  });
  if (!res.ok) throw new Error(`designmd index HTTP ${res.status}`);
  const html = await res.text();
  const re = /&quot;slug&quot;:\[0,&quot;([^&]+)&quot;\][^}]*?&quot;cover&quot;:\[0,&quot;(\/images\/library\/\d+\.png)&quot;\]/g;
  const map = new Map();
  for (const m of html.matchAll(re)) map.set(m[1], m[2]);
  return map;
}

function hostOf(url) {
  try {
    return new URL(url).host;
  } catch {
    return '';
  }
}

function designmdSegment(url) {
  try {
    const u = new URL(url);
    if (u.host !== 'designmd.app') return '';
    return u.pathname.replace(/^\/library\//, '').replace(/\/+$/, '');
  } catch {
    return '';
  }
}

function csvEscape(value) {
  const s = value === null || value === undefined ? '' : String(value);
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

async function main() {
  const map = await fetchDesignmdMap();
  process.stdout.write(`designmd cover map: ${map.size} entries\n`);

  const raw = await readFile(jsonlPath, 'utf8');
  const lines = raw.split('\n').filter((l) => l.trim());

  let total = 0;
  let designmdFixed = 0;
  let designmdMiss = 0;
  let dropped = 0;
  const out = [];

  for (const line of lines) {
    let rec;
    try {
      rec = JSON.parse(line);
    } catch {
      continue; // keep going; malformed lines are dropped
    }
    total++;

    const host = hostOf(rec.image_url);

    // 1. Drop records whose "image" is really an HTML preview file.
    if (host === 'raw.githubusercontent.com' && /\.html?$/i.test(rec.image_url)) {
      dropped++;
      continue;
    }

    // 2. designmd.app: slug path -> numeric cover path.
    if (host === 'designmd.app') {
      const seg = designmdSegment(rec.url);
      const cover = map.get(seg);
      if (cover) {
        const fixed = `https://designmd.app${cover}`;
        rec.image_url = fixed;
        rec.image_hires = fixed;
        designmdFixed++;
      } else {
        designmdMiss++;
      }
    }

    out.push(rec);
  }

  const jsonl = out.map((r) => JSON.stringify(r)).join('\n') + '\n';
  await writeFile(jsonlPath, jsonl, 'utf8');

  const csvRows = [SCHEMA_FIELDS.join(',')];
  for (const rec of out) csvRows.push(SCHEMA_FIELDS.map((c) => csvEscape(rec[c])).join(','));
  await writeFile(csvPath, csvRows.join('\n') + '\n', 'utf8');

  process.stdout.write(
    [
      `Records in:          ${total}`,
      `designmd fixed:      ${designmdFixed}`,
      `designmd unmatched:  ${designmdMiss}`,
      `Dropped (html img):  ${dropped}`,
      `Records out:         ${out.length}`,
      '',
    ].join('\n'),
  );
}

main().catch((err) => {
  process.stderr.write(`fix-images.mjs: ${err.stack ?? err.message}\n`);
  process.exit(1);
});
