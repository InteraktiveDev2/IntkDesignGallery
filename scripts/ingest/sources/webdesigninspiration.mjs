/**
 * webdesign-inspiration.com adapter — server-rendered listing pages.
 *
 *   GET https://www.webdesign-inspiration.com/web-designs?page=N  (~40-63/page, 50 pages)
 *
 * Every card (.c-designs-single) already carries everything we need, so the
 * detail page is never fetched: the visible title + detail path, the 600w
 * avif screenshot (hi-res png variant is derivable by swapping the suffix),
 * the publish date, and the outbound site URL base64-encoded in `data-l`
 * (the "VISIT WEBSITE" button). Records here never have a DESIGN.md, which
 * is fine: the brief only requires a live page + a home screenshot.
 */
import { politeDelay } from '../lib/http.mjs';
import { newRecord } from '../lib/record.mjs';
import {
  decodeEntities,
  normalizeSpace,
  slugify,
  absoluteUrl,
  stripTags,
  truncate,
} from '../lib/text.mjs';

const BASE = 'https://www.webdesign-inspiration.com';

/** "…-600.avif" -> "….png" (the full-size screenshot the site also serves). */
function deriveHires(imagePath) {
  if (!imagePath) return '';
  return imagePath.replace(/-600\.(avif|webp|jpe?g|png)$/i, '.png');
}

/** Decode every data-l base64 payload on a card. */
function decodeDataL(block) {
  const out = [];
  for (const m of block.matchAll(/data-l="([^"]+)"/g)) {
    try {
      const url = Buffer.from(m[1], 'base64').toString('utf8').trim();
      if (url) out.push(url);
    } catch {
      /* skip malformed payload */
    }
  }
  return out;
}

/** Total page count from the listing title ("Page 2 of 50"). */
function totalPages(html, fallback) {
  const m = /Page\s+\d+\s+of\s+(\d+)/i.exec(html);
  return m ? Number(m[1]) : fallback;
}

function parseCard(block, n) {
  const image = /<img\s+src="([^"]+)"/.exec(block);
  const nameRaw = /title="([^"]+)"/.exec(block);
  if (!image || !nameRaw) return null;

  const name = normalizeSpace(decodeEntities(nameRaw[1]));
  if (!name) return null;

  const imagePath = image[1];
  const decoded = decodeDataL(block);
  // Detail path: sometimes an <a href>, sometimes base64 in a stretched-link button.
  const detailPath =
    /href="(\/web-design\/[^"]+)"/.exec(block)?.[1] ??
    decoded.find((u) => u.startsWith('/web-design/')) ??
    '';
  // Outbound home URL: the "VISIT WEBSITE" button's base64 payload.
  const website = decoded.find((u) => /^https?:\/\//i.test(u)) ?? '';
  const slugGuess = detailPath.split('/').filter(Boolean).pop() || slugify(name);
  if (!slugGuess) return null;

  const alt = decodeEntities(/alt="([^"]*)"/.exec(image[0])?.[1] ?? '');

  return newRecord({
    id: `raw_webdesigninspiration_${n}`,
    name,
    slug: slugify(slugGuess),
    source: 'webdesign-inspiration',
    sources: 'webdesign-inspiration',
    url: detailPath ? absoluteUrl(BASE, detailPath) : '',
    website,
    image_url: absoluteUrl(BASE, imagePath),
    image_hires: absoluteUrl(BASE, deriveHires(imagePath)),
    description: truncate(normalizeSpace(stripTags(alt)).replace(/\s*Web Design$/i, ''), 300),
    _categories: { terms: ['web design inspiration'], style: [], genre: [], type: [] },
  });
}

export default {
  key: 'webdesign-inspiration',
  label: 'webdesign-inspiration.com',
  disabled: false,

  async *run(ctx) {
    const { http, cacheDir, limit = Infinity, pages = Infinity } = ctx;
    let n = 0;
    let maxPages = null;
    const seen = new Set();

    for (let page = 1; page <= pages && n < limit; page++) {
      if (maxPages !== null && page > maxPages) break;
      const { status, body } = await http(`${BASE}/web-designs?page=${page}`, {
        cacheDir,
        timeoutMs: 60000,
      });
      // Page 1 answers a 301 that curl follows; out-of-range pages 301 too.
      if (status === 404) break;
      if (status < 200 || status >= 300) throw new Error(`webdesign-inspiration page ${page}: HTTP ${status}`);
      if (maxPages === null) maxPages = totalPages(body, Infinity);

      const blocks = body.split('class="c-designs-single"').slice(1);
      if (!blocks.length) break;

      let added = 0;
      for (const block of blocks) {
        if (n >= limit) break;
        const rec = parseCard(block, n + 1);
        if (!rec) continue;
        const key = rec.url;
        if (seen.has(key)) continue;
        seen.add(key);
        n++;
        added++;
        yield rec;
      }
      if (!added && page > 1) break;
      await politeDelay(200, 350);
    }
  },
};
