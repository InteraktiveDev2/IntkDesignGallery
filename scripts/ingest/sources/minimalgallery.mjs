/**
 * minimal.gallery adapter — WordPress REST, no detail pages fetched.
 *
 *   GET https://minimal.gallery/wp-json/wp/v2/posts?per_page=100&page=N&_embed
 *
 * Featured media title/slug is often the target domain ("kalokyeung.com").
 * We only use it when it actually looks like a domain; otherwise website
 * stays empty (spec: never guess). Tags = WP terms + "minimal".
 */
import { politeDelay } from '../lib/http.mjs';
import { newRecord } from '../lib/record.mjs';
import { decodeEntities, normalizeSpace, slugify, stripTags, looksLikeDomain, truncate } from '../lib/text.mjs';

const BASE = 'https://minimal.gallery';
const TERM_SOURCES = ['minimal']; // always-attributed tag

/** Pick the best featured-media size without blowing up payload weight. */
function pickImage(featured) {
  const sizes = featured?.media_details?.sizes ?? {};
  return sizes.medium_large?.source_url || sizes.large?.source_url || featured?.source_url || '';
}

/** featured media title or slug when it is clearly a domain. */
function websiteFromMedia(featured) {
  const title = normalizeSpace(decodeEntities(featured?.title?.rendered ?? ''));
  if (looksLikeDomain(title)) return `https://${title.toLowerCase()}`;
  return '';
}

export function makeWpRecords(sourceKey, item, { extraTags = [], n }) {
  const embedded = item._embedded ?? {};
  const featured = (embedded['wp:featuredmedia'] ?? [])[0] ?? {};
  const categoryNames = [];
  const tagNames = [];
  for (const group of embedded['wp:term'] ?? []) {
    for (const t of group ?? []) {
      if (t.taxonomy === 'category') categoryNames.push(t.name);
      else if (t.taxonomy === 'post_tag') tagNames.push(t.name);
    }
  }
  const name = normalizeSpace(decodeEntities(item.title?.rendered ?? ''));
  return newRecord({
    id: `raw_${sourceKey}_${n}`,
    name,
    slug: slugify(item.slug || name),
    source: sourceKey,
    sources: sourceKey,
    url: item.link ?? '',
    website: websiteFromMedia(featured),
    image_url: pickImage(featured),
    description: normalizeSpace(truncate(stripTags(item.excerpt?.rendered ?? ''), 400)),
    category: categoryNames.filter((c) => !/uncategorized/i.test(c))[0] ?? '',
    _categories: {
      terms: [...tagNames, ...extraTags],
      genre: [],
    },
  });
}

export default {
  key: 'minimalgallery',
  label: 'minimal.gallery',
  disabled: false,

  async *run(ctx) {
    const { http, cacheDir, limit = Infinity, pages = Infinity } = ctx;
    let n = 0;
    for (let page = 1; page <= pages && n < limit; page++) {
      const url = `${BASE}/wp-json/wp/v2/posts?per_page=100&page=${page}&_embed`;
      const { status, body } = await http(url, { cacheDir, timeoutMs: 60000 });
      if (status === 400 || status === 404) break; // WP returns 400/404 past the last page
      if (status < 200 || status >= 300) throw new Error(`minimal.gallery page ${page}: HTTP ${status}`);
      const items = JSON.parse(body);
      if (!Array.isArray(items) || !items.length) break;

      for (const item of items) {
        if (n >= limit) break;
        n++;
        yield makeWpRecords('minimalgallery', item, { extraTags: TERM_SOURCES, n });
      }
      await politeDelay(300, 400);
    }
  },
};
