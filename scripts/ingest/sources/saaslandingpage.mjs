/**
 * saaslandingpage.com adapter — server-rendered listing pages.
 *
 *   GET https://saaslandingpage.com/page/N/   (11 cards/page, ~73 pages)
 *
 * The WP REST API paginates incorrectly (pages 3+ repeat page 2), so the
 * listing HTML is the source of truth. Every <article> carries the detail
 * link, 380/760 preview image, outbound "Visit Website" anchor, and useful
 * class tokens: category-*, tag-*, font-*, technology-*, palette-*.
 */
import { politeDelay } from '../lib/http.mjs';
import { newRecord } from '../lib/record.mjs';
import { decodeEntities, normalizeSpace, slugify, stripTags, stripTracking } from '../lib/text.mjs';

const BASE = 'https://saaslandingpage.com';

function classTokens(block) {
  const cls = /<article[^>]*class="([^"]*)"/i.exec(block)?.[1] ?? '';
  return cls.split(/\s+/).filter(Boolean);
}

function tokensWith(tokens, prefix) {
  return tokens
    .filter((t) => t.startsWith(prefix))
    .map((t) => t.slice(prefix.length).replace(/-/g, ' '))
    .filter(Boolean);
}

function firstMatch(re, text) {
  const m = re.exec(text);
  return m ? m[1] : '';
}

function parseArticle(block, n) {
  const tokens = classTokens(block);
  const name = normalizeSpace(
    stripTags(
      firstMatch(/<a[^>]*rel="bookmark"[^>]*>([\s\S]*?)<\/a>/i, block)
      || firstMatch(/<h2[^>]*>([\s\S]*?)<\/h2>/i, block),
    ),
  );
  const detailUrl = firstMatch(
    /<a[^>]*href="(https:\/\/saaslandingpage\.com\/[^"]+)"[^>]*rel="bookmark"/i,
    block,
  ) || firstMatch(/<a[^>]*href="(https:\/\/saaslandingpage\.com\/[^"]+)"[^>]*>/i, block);

  const outbound = stripTracking(
    firstMatch(
      /<a[^>]*href="(https?:\/\/(?!saaslandingpage\.com)[^"]+)"[^>]*title="Visit Website"/i,
      block,
    ),
  );

  const image =
    firstMatch(/<img[^>]*src="([^"]*-380x475\.[a-z]+)"/i, block)
    || firstMatch(/<img[^>]*src="([^"]+)"/i, block);
  const imageHires = firstMatch(/srcset="([^"\s]+)\s+2x"/i, block) || '';

  const tags = tokensWith(tokens, 'tag-');
  const technologies = tokensWith(tokens, 'technology-');
  const fonts = tokensWith(tokens, 'font-');
  const categories = tokensWith(tokens, 'category-');

  return newRecord({
    id: `raw_saaslandingpage_${n}`,
    name,
    slug: slugify(name || detailUrl.split('/').filter(Boolean).pop() || ''),
    source: 'saaslandingpage',
    sources: 'saaslandingpage',
    url: detailUrl,
    website: outbound,
    image_url: image,
    image_hires: imageHires,
    category: '',
    fonts: fonts.join(';'),
    description: '',
    _categories: {
      terms: [...tags, ...technologies, ...categories].filter(Boolean),
      style: [],
      genre: [],
      type: [],
    },
  });
}

export default {
  key: 'saaslandingpage',
  label: 'saaslandingpage.com',
  disabled: false,

  async *run(ctx) {
    const { http, cacheDir, limit = Infinity, pages = Infinity } = ctx;
    let n = 0;
    for (let page = 1; page <= pages && n < limit; page++) {
      const url = `${BASE}/page/${page}/`;
      const { status, body } = await http(url, { cacheDir, timeoutMs: 60000 });
      if (status === 404) break;
      if (status < 200 || status >= 300) throw new Error(`saaslandingpage page ${page}: HTTP ${status}`);

      const articles = body.match(/<article\b[\s\S]*?<\/article>/gi) ?? [];
      if (!articles.length) break;

      for (const block of articles) {
        if (n >= limit) break;
        const rec = parseArticle(block, n + 1);
        if (!rec.name || !rec.image_url) continue;
        n++;
        rec.id = `raw_saaslandingpage_${n}`;
        yield rec;
      }
      await politeDelay(200, 300);
    }
  },
};
