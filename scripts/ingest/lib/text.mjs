/**
 * Text / HTML helpers: entity decoding, tag stripping, JSON-LD extraction,
 * slugs, URL and domain normalization. Zero dependencies, regex-based —
 * good enough for the predictable markup of these galleries.
 */

const NAMED_ENTITIES = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ',
  ndash: '–', mdash: '—', hellip: '…', middot: '·', bull: '•',
  laquo: '«', raquo: '»', lsquo: '‘', rsquo: '’', ldquo: '“', rdquo: '”',
  copy: '©', reg: '®', trade: '™', deg: '°', euro: '€', pound: '£',
  sect: '§', para: '¶', times: '×',
};

/** Decode named, decimal and hex HTML entities (single pass, no recursion). */
export function decodeEntities(str) {
  if (!str) return '';
  return String(str).replace(/&(#x?[0-9a-fA-F]+|[a-zA-Z][a-zA-Z0-9]*);/g, (m, body) => {
    if (body[0] === '#') {
      const code = body[1] === 'x' || body[1] === 'X'
        ? parseInt(body.slice(2), 16)
        : parseInt(body.slice(1), 10);
      return Number.isFinite(code) && code >= 0 && code <= 0x10ffff
        ? String.fromCodePoint(code)
        : m;
    }
    const lower = body.toLowerCase();
    return Object.prototype.hasOwnProperty.call(NAMED_ENTITIES, lower) ? NAMED_ENTITIES[lower] : m;
  });
}

/** Remove scripts/styles/tags, decode entities, collapse whitespace. */
export function stripTags(html) {
  if (!html) return '';
  const noTags = String(html)
    .replace(/<script[\s\S]*?<\/script>/gi, ' ')
    .replace(/<style[\s\S]*?<\/style>/gi, ' ')
    .replace(/<[^>]+>/g, ' ');
  return normalizeSpace(decodeEntities(noTags));
}

export function normalizeSpace(str) {
  return String(str ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Return every parsed <script type="application/ld+json"> block from an HTML
 * document. JSON-LD may be a single object or an array — arrays are flattened.
 */
export function parseJsonLdBlocks(html) {
  const out = [];
  if (!html) return out;
  const re = /<script[^>]*type=["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi;
  let m;
  while ((m = re.exec(html))) {
    try {
      const parsed = JSON.parse(m[1].trim());
      if (Array.isArray(parsed)) out.push(...parsed);
      else if (parsed && typeof parsed === 'object') out.push(parsed);
    } catch {
      /* malformed block — skip, galleries sometimes emit invalid JSON-LD */
    }
  }
  return out;
}

/** Lowercase, strip accents, non-alphanumerics -> spaces, collapse. */
export function normalizeText(str) {
  return normalizeSpace(
    String(str ?? '')
      .toLowerCase()
      .normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '')
      .replace(/[^a-z0-9]+/g, ' '),
  );
}

export function slugify(str) {
  const norm = normalizeText(str).replace(/ +/g, '-');
  return norm.replace(/^-+|-+$/g, '').slice(0, 80);
}

/** Resolve href against base; returns '' for invalid/empty input. */
export function absoluteUrl(base, href) {
  if (!href) return '';
  try {
    return new URL(href, base).toString();
  } catch {
    return '';
  }
}

/**
 * hostname, lowercased, leading "www." stripped. Accepts a full URL or a bare
 * host. Returns '' when the value cannot be parsed as a URL.
 */
export function normalizeDomain(urlOrHost) {
  if (!urlOrHost) return '';
  let host = '';
  try {
    const u = new URL(/^[a-z][a-z0-9+.-]*:\/\//i.test(urlOrHost) ? urlOrHost : `https://${urlOrHost}`);
    host = u.hostname.toLowerCase();
  } catch {
    return '';
  }
  if (!host.includes('.')) return '';
  return host.replace(/^www\./, '');
}

/** True when the string looks like a bare domain ("example.com"). */
export function looksLikeDomain(str) {
  return /^[a-z0-9]([a-z0-9-]*[a-z0-9])?(\.[a-z0-9]([a-z0-9-]*[a-z0-9])?)*\.[a-z]{2,24}$/.test(
    String(str ?? '').trim().toLowerCase(),
  );
}

const TRACKING_PARAM_RE = /^(utm_|ref|source|gclid|fbclid|irclickid|mc_|pk_|piwik)/i;

/** Drop obvious tracking/referral query params from an outbound URL. */
export function stripTracking(url) {
  if (!url) return '';
  try {
    const u = new URL(url);
    for (const key of [...u.searchParams.keys()]) {
      if (TRACKING_PARAM_RE.test(key)) u.searchParams.delete(key);
    }
    u.hash = '';
    if (u.searchParams.size) return u.toString();
    // Nothing meaningful left: return origin + path without the empty "?".
    const p = u.pathname === '/' ? '' : u.pathname.replace(/\/+$/, '');
    return `${u.origin}${p}`;
  } catch {
    return url;
  }
}

const STOPWORDS = new Set([
  // English
  'the', 'and', 'for', 'with', 'your', 'you', 'our', 'are', 'was', 'this', 'that',
  'from', 'into', 'than', 'then', 'them', 'they', 'their', 'its', 'it', 'is', 'in',
  'on', 'at', 'to', 'of', 'a', 'an', 'we', 'be', 'by', 'or', 'as', 'but', 'not',
  'all', 'new', 'now', 'just', 'more', 'most', 'much', 'very', 'can', 'will',
  // Spanish
  'el', 'la', 'los', 'las', 'un', 'una', 'que', 'de', 'del', 'en', 'con', 'para',
  'por', 'su', 'es', 'se', 'lo', 'al', 'no', 'si', 'como', 'mas', 'tambien', 'y',
]);

/**
 * Crude keyword extraction for taglines: meaningful words only, length >= 3,
 * no stopwords, no pure numbers. Used to seed `tags` where sources have none.
 */
export function detectKeywords(text, max = 6) {
  const seen = new Set();
  const out = [];
  for (const word of normalizeText(text).split(' ')) {
    if (word.length < 3 || STOPWORDS.has(word) || /^\d+$/.test(word)) continue;
    if (seen.has(word)) continue;
    seen.add(word);
    out.push(word);
    if (out.length >= max) break;
  }
  return out;
}

/** Truncate on a word boundary and append an ellipsis. */
export function truncate(str, n = 500) {
  const s = String(str ?? '');
  if (s.length <= n) return s;
  const cut = s.slice(0, n);
  const sp = cut.lastIndexOf(' ');
  return `${(sp > 40 ? cut.slice(0, sp) : cut).trimEnd()}…`;
}
