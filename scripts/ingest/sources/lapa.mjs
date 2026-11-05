/**
 * lapa.ninja adapter.
 *
 *   GET https://www.lapa.ninja/post/page/N/   (24 cards/page, ~7.5k total)
 *
 * Cards are server-rendered Tailwind markup; join key is the card's overlay
 * anchor `<a title="NAME" class="absolute inset-0" href="/post/SLUG/">`.
 * Thumb (1x/2x), hover tagline and outbound ?ref=lapaninja link sit before
 * that anchor within the same card, so we window each card and fish.
 * --enrich additionally fetches each detail page for "genre" + meta keywords.
 */
import { politeDelay, mapLimit } from '../lib/http.mjs';
import { newRecord } from '../lib/record.mjs';
import { decodeEntities, normalizeSpace, slugify, detectKeywords, truncate, absoluteUrl } from '../lib/text.mjs';

const BASE = 'https://www.lapa.ninja';

const CARD_RE = /<a\s+title="([^"]+)"\s+class="[^"]*absolute\s+inset-0[^"]*"\s+href="\/post\/([^"\/]+)\/"[^>]*>\s*<\/a>/g;
const IMG_RE = /<img src="(https:\/\/cdn\.lapa\.ninja\/assets\/images\/1x\/[^"]+)"[^>]*srcSet="[^"]*images\/2x\/([^"\s]+) 2x/;
const IMG_FALLBACK_RE = /<img src="(https:\/\/cdn\.lapa\.ninja\/assets\/images\/1x\/[^"]+)"/;
const TAGLINE_RE = /class="text-white text-lg font-medium">([^<]*)</;
const OUTBOUND_RE = /href="(https:\/\/[^"]+\?ref=lapaninja)"/;

/** Parse one card window (markup from previous card end to this anchor). */
function parseCardWindow(window) {
  const img = IMG_RE.exec(window);
  const image1x = img ? img[1] : (IMG_FALLBACK_RE.exec(window)?.[1] ?? '');
  const image2x = img ? `https://cdn.lapa.ninja/assets/images/2x/${img[2]}` : '';
  const tagline = normalizeSpace(decodeEntities(TAGLINE_RE.exec(window)?.[1] ?? ''));
  const outbound = OUTBOUND_RE.exec(window)?.[1]?.replace(/\?ref=lapaninja.*$/i, '') ?? '';
  return { image1x, image2x, tagline, outbound };
}

/** Detail page: JSON-LD "genre" and <meta name="keywords"> for enrichment. */
function parseDetail(body) {
  const genre = [];
  const gm = /"genre"\s*:\s*\[([^\]]*)\]|"genre"\s*:\s*"([^"]+)"/.exec(body);
  if (gm) {
    if (gm[1]) for (const raw of gm[1].split(',')) {
      const g = raw.replace(/["\s]+/g, ' ').trim().replace(/^ | $/g, '');
      if (g) genre.push(g);
    }
    if (gm[2]) genre.push(gm[2]);
  }
  const kw = /<meta\s+name="keywords"\s+content="([^"]*)"/i.exec(body)?.[1] ?? '';
  const keywords = kw.split(',').map((s) => s.trim()).filter(Boolean);
  return { genre, keywords };
}

export default {
  key: 'lapa',
  label: 'lapa.ninja',
  disabled: false,

  async *run(ctx) {
    const { http, cacheDir, limit = Infinity, pages = Infinity, enrich = false, concurrency = 4 } = ctx;
    const seenSlugs = new Set();
    let n = 0;

    for (let page = 1; page <= pages && n < limit; page++) {
      const { status, body } = await http(`${BASE}/post/page/${page}/`, { cacheDir });
      if (status === 404) break; // beyond the last page
      if (status < 200 || status >= 300) throw new Error(`lapa page ${page}: HTTP ${status}`);

      // Collect cards: anchor positions delimit each card window.
      const anchors = [];
      CARD_RE.lastIndex = 0;
      let m;
      while ((m = CARD_RE.exec(body))) {
        anchors.push({ name: decodeEntities(m[1]), slug: m[2], start: m.index, end: m.index + m[0].length });
      }
      if (!anchors.length) break;
      anchors.sort((a, b) => a.start - b.start);

      const cards = [];
      for (let i = 0; i < anchors.length; i++) {
        const a = anchors[i];
        // Raw window spans from the previous card's overlay anchor to this
        // card's anchor; its head belongs to the *previous* card's caption
        // (which also holds a ?ref link). Slide the start forward to this
        // card's own <img> so tagline/outbound matches can't be misattributed.
        const winFrom = i === 0 ? Math.max(0, a.start - 4000) : anchors[i - 1].end;
        let win = body.slice(winFrom, a.start);
        const imgAt = win.indexOf('cdn.lapa.ninja/assets/images/');
        if (imgAt > 0) win = win.slice(Math.max(0, win.lastIndexOf('<img', imgAt)));
        cards.push({ ...a, ...parseCardWindow(win) });
      }

      // Optional enrichment: fetch each detail page (bounded by limit).
      let details = new Map();
      if (enrich) {
        const targets = cards.slice(0, Math.max(0, limit - n));
        const fetched = await mapLimit(targets, concurrency, async (c) => {
          await politeDelay(200, 400);
          const { status: s, body: b } = await http(`${BASE}/post/${c.slug}/`, { cacheDir });
          return [c.slug, s >= 200 && s < 300 ? parseDetail(b) : { genre: [], keywords: [] }];
        });
        details = new Map(fetched);
      }

      let added = 0;
      for (const c of cards) {
        if (seenSlugs.has(c.slug)) continue;
        if (n >= limit) break;
        seenSlugs.add(c.slug);
        added++;
        n++;

        const det = details.get(c.slug) ?? { genre: [], keywords: [] };
        yield newRecord({
          id: `raw_lapa_${n}`,
          name: c.name,
          slug: slugify(c.name || c.slug),
          source: 'lapa',
          sources: 'lapa',
          url: absoluteUrl(BASE, `/post/${c.slug}/`),
          website: c.outbound,
          image_url: c.image1x,
          image_hires: c.image2x,
          description: truncate(c.tagline, 400),
          category: det.genre[0] ?? '',
          _categories: {
            genre: det.genre,
            terms: det.keywords.length ? det.keywords : detectKeywords(`${c.name} ${c.tagline}`),
          },
        });
      }
      if (!added) break;
      await politeDelay(250, 350);
    }
  },
};
