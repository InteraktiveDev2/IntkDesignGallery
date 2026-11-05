/**
 * httpster adapter.
 *
 *   GET https://httpster.net/websites.json        (index, ~3.2k items)
 *   GET https://httpster.net/website/{slug}/      (detail: og:image/description)
 *
 * The outbound website URL is inferred from the og:image filename, which is
 * named `{domain}-{NN}-{hash}.{ext}`. The listing's accent color is kept as a
 * tag. og:description carries style + industry wording the classifier eats.
 */
import { politeDelay, mapLimit } from '../lib/http.mjs';
import { newRecord } from '../lib/record.mjs';
import { decodeEntities, normalizeSpace, slugify, stripTags, looksLikeDomain } from '../lib/text.mjs';

const BASE = 'https://httpster.net';

/** makingsoftware.com-01-c1JdR.jpg -> https://makingsoftware.com */
function websiteFromImageName(imageUrl) {
  if (!imageUrl) return '';
  // httpster serves og:image with a doubled slash (https://site//assets/...)
  // that trips URL parsing, so take the last path segment by string ops.
  const file = imageUrl.split('?')[0].split('#')[0].split('/').filter(Boolean).pop() ?? '';
  try {
    const stem = decodeURIComponent(file.replace(/\.(jpe?g|png|webp|gif|avif)$/i, ''));
    // Filename is {domain}-{NN}-{hash}; domains may contain hyphens, so take
    // every leading part up to and including the first one ending in a TLD.
    const parts = stem.split('-');
    for (let j = 0; j < parts.length; j++) {
      if (parts[j].includes('.')) {
        const candidate = parts.slice(0, j + 1).join('-');
        if (looksLikeDomain(candidate)) return `https://${candidate}`;
        break;
      }
    }
  } catch {
    /* unparseable — no website */
  }
  return '';
}

function metaContent(html, prop) {
  const m = new RegExp(`<meta[^>]+property=["']${prop}["'][^>]+content=["']([^"']*)["']|<meta[^>]+content=["']([^"']*)["'][^>]+property=["']${prop}["']`, 'i').exec(html);
  return m ? decodeEntities(m[1] ?? m[2] ?? '') : '';
}

export default {
  key: 'httpster',
  label: 'httpster.net',
  disabled: false,

  async *run(ctx) {
    const { http, cacheDir, limit = Infinity, pages = Infinity, concurrency = 6 } = ctx;

    const { status, body } = await http(`${BASE}/websites.json`, { cacheDir, timeoutMs: 60000 });
    if (status < 200 || status >= 300) throw new Error(`httpster index: HTTP ${status}`);
    const index = JSON.parse(body);
    let items = (index.websites ?? []).filter((w) => w.url && !w.sponsored);
    // httpster has one index "page"; --pages translates to an item cap here.
    if (Number.isFinite(pages)) items = items.slice(0, Math.min(items.length, pages * 100));
    if (Number.isFinite(limit)) items = items.slice(0, limit);

    // Detail pages concurrently, but yield in listing order (stable ids).
    const details = await mapLimit(items, concurrency, async (item) => {
      await politeDelay(200, 400);
      const detailUrl = `${BASE}${item.url}`;
      try {
        const { status: s, body: html } = await http(detailUrl, { cacheDir, retries: 2 });
        if (s < 200 || s >= 300) return { detailUrl, image: '', description: '' };
        return {
          detailUrl,
          image: metaContent(html, 'og:image'),
          description: metaContent(html, 'og:description'),
        };
      } catch {
        return { detailUrl, image: '', description: '' };
      }
    });

    let n = 0;
    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      const det = details[i];
      n++;
      // "… website design. Featured on Httpster, award winning …" → keep the
      // editorial part only; the boilerplate would pollute keyword scoring.
      const description = normalizeSpace(stripTags(det.description))
        .replace(/featured on httpster.*$/i, '')
        .trim()
        .replace(/,?\s*website design\.?$/i, '')
        .trim();
      yield newRecord({
        id: `raw_httpster_${n}`,
        name: normalizeSpace(decodeEntities(item.title ?? '')),
        slug: slugify(item.title ?? item.url),
        source: 'httpster',
        sources: 'httpster',
        url: det.detailUrl,
        website: websiteFromImageName(det.image),
        image_url: det.image,
        description,
        category: '',
        _categories: {
          terms: [item.color].filter(Boolean),
          genre: [],
        },
      });
    }
  },
};
