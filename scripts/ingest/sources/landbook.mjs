/**
 * land-book adapter.
 *
 *   GET https://land-book.com/?page=N   (20 items/page, ~10.6k total)
 *
 * Listing page carries a JSON-LD ItemList (name, detail url with numeric id,
 * 1200w image). Outbound website links live in the card's visit_button anchor
 * with data-analytics-website-id + ?ref=land-book.com — joined by numeric id.
 * curl + Chrome UA is required (node fetch gets 403).
 */
import { politeDelay } from '../lib/http.mjs';
import { newRecord } from '../lib/record.mjs';
import { parseJsonLdBlocks, decodeEntities, normalizeSpace, slugify } from '../lib/text.mjs';

const BASE = 'https://land-book.com';

/** id -> outbound URL from all visit_button anchors on the page. */
function collectOutboundLinks(html) {
  const map = new Map();
  // Anchor attrs may appear in any order; match the <a ...> tag then fish.
  const re = /<a\b[^>]*data-analytics-website-id="(\d+)"[^>]*data-analytics-link-type="visit_button"[^>]*>|<a\b[^>]*data-analytics-link-type="visit_button"[^>]*data-analytics-website-id="(\d+)"[^>]*>/g;
  let m;
  while ((m = re.exec(html))) {
    const id = m[1] ?? m[2];
    const href = /href="([^"]+)"/.exec(m[0]);
    if (id && href && /^https?:\/\//.test(href[1])) map.set(id, decodeEntities(href[1]));
  }
  // Fallback pattern used elsewhere on the site: href first, attrs later.
  const re2 = /<a\b[^>]*href="(https?:\/\/[^"]+)"[^>]*data-analytics-website-id="(\d+)"[^>]*>/g;
  while ((m = re2.exec(html))) {
    if (!m[1].includes('land-book.com') && !map.has(m[2])) map.set(m[2], decodeEntities(m[1]));
  }
  return map;
}

export default {
  key: 'landbook',
  label: 'land-book.com',
  disabled: false,

  async *run(ctx) {
    const { http, cacheDir, limit = Infinity, pages = Infinity } = ctx;
    const seenIds = new Set();
    let n = 0;

    for (let page = 1; page <= pages && n < limit; page++) {
      const { status, body } = await http(`${BASE}/?page=${page}`, { cacheDir });
      // The gallery advertises ~10.6k items but pagination stops at page 500;
      // past that it returns 404. Treat it as end-of-list, not a failure.
      if (status === 404) break;
      if (status < 200 || status >= 300) throw new Error(`land-book page ${page}: HTTP ${status}`);

      const itemList = parseJsonLdBlocks(body).find((b) => b['@type'] === 'ItemList');
      const elements = itemList?.itemListElement ?? [];
      if (!elements.length) break; // past the last page

      const outbound = collectOutboundLinks(body);
      let added = 0;
      for (const el of elements) {
        const item = el.item ?? {};
        const detailUrl = item.url ?? '';
        const idm = /\/websites\/(\d+)-/.exec(detailUrl);
        if (!idm) continue;
        const id = idm[1];
        if (seenIds.has(id)) continue; // overflow pages may repeat items
        seenIds.add(id);
        added++;
        n++;

        const website = outbound.get(id) ?? '';
        yield newRecord({
          id: `raw_landbook_${n}`,
          name: normalizeSpace(decodeEntities(item.name ?? '')),
          slug: slugify(item.name ?? detailUrl.split('/').pop() ?? ''),
          source: 'landbook',
          sources: 'landbook',
          url: detailUrl,
          // ?ref=... stripped here because the ref param is pure tracking.
          website: website.replace(/\?ref=land-book\.com.*$/i, ''),
          image_url: item.image ?? '',
          description: '',
          category: '',
        });
        if (n >= limit) break;
      }
      if (!added) break; // page contained only already-seen items
      await politeDelay(250, 350);
    }
  },
};
