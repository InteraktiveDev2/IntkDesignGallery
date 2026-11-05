/**
 * siteinspire adapter — official MCP JSON-RPC API.
 *
 *   POST https://www.siteinspire.com/api/mcp
 *   list_websites pages (publishedAt desc) provide the records.
 *   all_categories + explore_websites build url -> {subject,style,type,platform}
 *   maps used by the classifier (subject/style win over keyword guessing).
 *
 * The category crawl is the expensive part (~120 categories), so it stops
 * early once every collected website url is covered (typical with --limit),
 * is capped per category page-walk, and can be trimmed with --category-limit.
 */
import { politeDelay } from '../lib/http.mjs';
import { newRecord } from '../lib/record.mjs';
import { decodeEntities, normalizeText, slugify } from '../lib/text.mjs';

const API = 'https://www.siteinspire.com/api/mcp';
const PAGE_SIZE = 50;
const CATEGORY_PAGE_CAP = 60;   // safety cap: pages per category cursor walk
const CATEGORY_REQUEST_CAP = 600; // in partial (--limit) runs

const RPC_HEADERS = {
  'content-type': 'application/json',
  accept: 'application/json, text/event-stream',
};

/** MCP responses may be plain JSON or SSE ("data: {...}") — unwrap both. */
function unwrapBody(body) {
  const trimmed = body.trimStart();
  if (trimmed.startsWith('event:') || trimmed.startsWith('data:')) {
    for (const line of body.split('\n')) {
      if (line.startsWith('data:')) return line.slice(5).trim();
    }
  }
  return body;
}

let rpcId = 0;
async function rpc(http, name, args) {
  const payload = JSON.stringify({
    jsonrpc: '2.0', id: ++rpcId, method: 'tools/call',
    params: { name, arguments: args },
  });
  const { status, body } = await http(API, { method: 'POST', headers: RPC_HEADERS, data: payload });
  if (status < 200 || status >= 300) throw new Error(`siteinspire API HTTP ${status}`);
  const envelope = JSON.parse(unwrapBody(body));
  if (envelope.error) throw new Error(`siteinspire RPC error: ${JSON.stringify(envelope.error).slice(0, 300)}`);
  const text = envelope.result?.content?.[0]?.text;
  if (!text) throw new Error('siteinspire RPC result missing content[0].text');
  return JSON.parse(text);
}

/** Crawl one category through opaque cursors, filling catIndex. */
async function crawlCategory(http, cat, targets, catIndex, log) {
  let cursor = null;
  for (let page = 0; page < CATEGORY_PAGE_CAP; page++) {
    const args = { categorySlugs: [cat.slug], scope: 'recent' };
    if (cursor) args.cursor = cursor;
    let res;
    try {
      res = await rpc(http, 'explore_websites', args);
    } catch (err) {
      log(`siteinspire category ${cat.slug}: stopping crawl (${err.message})`);
      return;
    }
    for (const site of res.websites ?? []) {
      const entry = catIndex.get(site.url) ?? {
        subject: new Set(), style: new Set(), type: new Set(), platform: new Set(),
      };
      entry[cat.context].add(cat.name);
      catIndex.set(site.url, entry);
    }
    cursor = res.nextCursor ?? null;
    if (!cursor) return;
    await politeDelay(150, 250);
  }
}

export default {
  key: 'siteinspire',
  label: 'siteinspire.com',
  disabled: false,

  async *run(ctx) {
    const { http, limit = Infinity, pages = Infinity, categoryLimit = 0, concurrency = 4, log = () => {} } = ctx;

    // 1) Listing pages -----------------------------------------------------
    const collected = [];
    let globalTotal = Infinity;
    for (let page = 1; page <= pages && collected.length < limit; page++) {
      const res = await rpc(http, 'list_websites', {
        page, pageSize: PAGE_SIZE, sortBy: 'publishedAt', sortDirection: 'desc',
      });
      globalTotal = res.metadata?.total ?? globalTotal;
      const sites = res.websites ?? [];
      if (!sites.length) break;
      for (const site of sites) {
        collected.push(site);
        if (collected.length >= limit) break;
      }
      await politeDelay(200, 300);
    }

    // 2) Category map (context -> names per website url) --------------------
    const catIndex = new Map();
    const partialRun = collected.length < globalTotal; // --limit/--pages used
    if (ctx.categories !== false) {
      const catsRes = await rpc(http, 'all_categories', {});
      const wanted = ['style', 'subject', 'type', 'platform'];
      // With --category-limit, keep only the N fattest categories per context.
      const perContext = {};
      if (categoryLimit > 0) {
        for (const c of (catsRes.categories ?? [])) {
          (perContext[c.context] ??= []).push(c);
        }
      }
      let cats = (catsRes.categories ?? [])
        .filter((c) => wanted.includes(c.context))
        .filter((c) => {
          if (!categoryLimit) return true;
          const pool = (perContext[c.context] ?? []).slice().sort((a, b) => (b.websitesCount ?? 0) - (a.websitesCount ?? 0));
          return pool.indexOf(c) < categoryLimit;
        })
        .map((c) => ({
          name: c.name,
          context: c.context,
          count: c.websitesCount ?? 0,
          slug: c.url.split('/').filter(Boolean).pop(),
        }));

      const urls = new Set(collected.map((s) => s.url));
      let requests = 0;
      const cap = partialRun ? CATEGORY_REQUEST_CAP : Infinity;
      // Walk categories in chunks; stop early in partial runs once all of
      // our collected urls have been seen in some category.
      for (let i = 0; i < cats.length; i += concurrency) {
        const chunk = cats.slice(i, i + concurrency);
        await Promise.all(chunk.map(async (cat) => {
          if (requests >= cap) return;
          requests++;
          await crawlCategory(http, cat, urls, catIndex, log);
        }));
        if (requests >= cap) break;
        if (partialRun && [...urls].every((u) => catIndex.has(u))) break;
      }
    }

    // 3) Yield normalized records ------------------------------------------
    let n = 0;
    for (const site of collected) {
      n++;
      const cats = catIndex.get(site.url);
      const subjectNames = cats ? [...cats.subject] : [];
      const styleNames = cats ? [...cats.style] : [];
      const typeNames = cats ? [...cats.type] : [];
      const platformNames = cats ? [...cats.platform] : [];
      const name = site.title ? decodeEntities(site.title) : (site.urlHost || '');
      yield newRecord({
        id: `raw_siteinspire_${n}`,
        name,
        slug: slugify(site.title || site.urlHost || ''),
        source: 'siteinspire',
        sources: 'siteinspire',
        url: site.url,
        website: site.websiteUrl || (site.urlHost ? `https://${site.urlHost}` : ''),
        image_url: site.screenshotUrl || '',
        category: subjectNames[0] || '',
        description: '',
        _categories: {
          subject: subjectNames,
          style: styleNames,
          type: typeNames,
          platform: platformNames,
          genre: [],
          terms: [],
        },
      });
    }
  },
};
