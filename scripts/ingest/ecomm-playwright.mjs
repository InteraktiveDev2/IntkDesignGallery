#!/usr/bin/env node
/**
 * ecomm.design ingest — Playwright fallback.
 *
 * ecomm.design sits behind Cloudflare and returns 403 to curl/node fetch, but
 * a real Chromium session gets the server-rendered listing normally. This
 * script uses the playwright-core install that lives in the sibling Scrappy
 * repo (the same browser stack the user already uses), paginates the gallery
 * and writes Data/raw/ecomm-design.jsonl.
 *
 *   node scripts/ingest/ecomm-playwright.mjs [--pages N] [--limit N]
 *
 * It is optional: the rest of the pipeline is zero-dependency and curl-based.
 */
import { appendFileSync, mkdirSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { newRecord } from './lib/record.mjs';
import { ensureClassified } from './lib/classify.mjs';
import { decodeEntities, normalizeSpace, stripTracking, slugify } from './lib/text.mjs';

const CHROME = process.env.CHROME_PATH || '/usr/bin/chromium';
const SCRAPPY_PKG = '/home/remo/Programming/Interaktive/Scrappy/package.json';
const OUT = path.resolve('Data/raw/ecomm-design.jsonl');
const UA =
  'Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) ' +
  'Chrome/148.0.0.0 Safari/537.36';

function parseArgs(argv) {
  const opts = { pages: Infinity, limit: Infinity };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === '--pages') opts.pages = Math.max(1, Number(argv[++i]));
    else if (argv[i] === '--limit') opts.limit = Math.max(1, Number(argv[++i]));
  }
  return opts;
}

function loadChromium() {
  const require = createRequire(SCRAPPY_PKG);
  try {
    return require('playwright-core').chromium;
  } catch {
    // Fallback when the script is run from a different checkout layout.
    return require('/home/remo/Programming/Interaktive/Scrappy/node_modules/playwright-core').chromium;
  }
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Extract one page of cards from the live DOM. */
async function readCards(page) {
  return page.$$eval('.card-website', (els) =>
    els.map((el) => {
      const nameLink = el.querySelector('.website-meta-left a');
      const detailLink = el.querySelector('a[href*="/site/"]');
      const img = el.querySelector('img');
      const siteLink = el.querySelector('a.site-link');
      const srcset = img?.getAttribute('srcset') || '';
      const hiRes = srcset
        .split(',')
        .map((s) => s.trim().split(' ')[0])
        .find((u) => /-736x968\./.test(u)) || '';
      return {
        name: nameLink?.textContent?.trim() || '',
        detail: detailLink?.href || '',
        image: img?.currentSrc || img?.src || '',
        imageHires: hiRes,
        website: siteLink?.href || '',
      };
    }),
  );
}

async function main() {
  const opts = parseArgs(process.argv.slice(2));
  const chromium = loadChromium();
  const browser = await chromium.launch({ executablePath: CHROME, headless: true });
  const context = await browser.newContext({
    userAgent: UA,
    viewport: { width: 1440, height: 960 },
    locale: 'es-AR',
  });
  const page = await context.newPage();

  mkdirSync(path.dirname(OUT), { recursive: true });
  writeFileSync(OUT, '');

  let total = 0;
  const seen = new Set();
  try {
    for (let p = 1; p <= opts.pages; p++) {
      const url = `https://ecomm.design/?fwp_paged=${p}`;
      const res = await page.goto(url, { waitUntil: 'domcontentloaded', timeout: 60000 });
      if (res && res.status() >= 400) break;
      await page.waitForTimeout(900);

      const cards = await readCards(page);
      if (!cards.length) break;

      const lines = [];
      for (const card of cards) {
        if (total >= opts.limit) break;
        if (!card.name || !card.detail || !card.image) continue;
        const key = card.detail;
        if (seen.has(key)) continue;
        seen.add(key);
        total++;

        const rec = newRecord({
          id: `raw_ecomm-design_${total}`,
          name: normalizeSpace(decodeEntities(card.name)),
          slug: slugify(card.name || card.detail.split('/').filter(Boolean).pop() || ''),
          source: 'ecomm-design',
          sources: 'ecomm-design',
          url: card.detail,
          website: stripTracking(card.website),
          image_url: card.image,
          image_hires: card.imageHires,
          description: '',
          category: '',
          _categories: { terms: ['ecommerce'], genre: [], style: [], type: [] },
        });
        ensureClassified(rec);
        lines.push(JSON.stringify(rec));
      }
      if (lines.length) appendFileSync(OUT, `${lines.join('\n')}\n`);
      if (total >= opts.limit) break;
      if (p % 10 === 0) process.stdout.write(`ecomm.design: ${total} records (page ${p})\n`);
      await sleep(400 + Math.floor(Math.random() * 400));
    }
  } finally {
    await context.close();
    await browser.close();
  }

  process.stdout.write(`ecomm.design: ${total} records -> ${OUT}\n`);
}

main().catch((err) => {
  process.stderr.write(`ecomm-playwright: ${err.stack ?? err.message}\n`);
  process.exit(1);
});
