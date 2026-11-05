/**
 * Deterministic record classifier.
 *
 * Pipeline (follows the SDD-style rules literally):
 *   1. Source mapping: explicit subject/genre/style/category labels from the
 *      gallery (kept in rec._categories by the adapters, or in rec.category)
 *      resolve through LABEL_TO_* tables and count as explicit votes.
 *   2. Keyword scoring over name+description+category+tags+domain+slug with
 *      boundary-aware matching ("ai" hits "AI-powered", never "said").
 *   3. industry  = explicit > top keyword score > source default > other.
 *   4. styles    = explicit labels > keyword hits > [] (never invented).
 *   5. theme     = explicit > dark/light keywords > "".
 *
 * Returns a `classification` debug object that callers keep out of the JSONL.
 */
import {
  INDUSTRIES, STYLES, INDUSTRY_SYNONYMS, STYLE_SYNONYMS, THEME_WORDS,
  LABEL_TO_INDUSTRY, LABEL_TO_STYLE, SOURCE_DEFAULT_INDUSTRY,
  SOURCE_BUSINESS_TYPE, normalizedLabelMap,
} from './taxonomy.mjs';
import { normalizeText, normalizeDomain } from './text.mjs';
import { splitList } from './record.mjs';

// Pre-built lookup maps with normalized keys.
const INDUSTRY_BY_LABEL = normalizedLabelMap(LABEL_TO_INDUSTRY);
const STYLE_BY_LABEL = normalizedLabelMap(LABEL_TO_STYLE);

// Per-single-word boundary regex cache: "ai" must not match "said".
const BOUNDARY_CACHE = new Map();
function boundaryRe(word) {
  let re = BOUNDARY_CACHE.get(word);
  if (!re) {
    const esc = word.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    re = new RegExp(`(^|[^a-z0-9])${esc}($|[^a-z0-9])`);
    BOUNDARY_CACHE.set(word, re);
  }
  return re;
}

/** Count dictionary hits inside one normalized haystack. */
function scoreDictionary(dict, hay, weights, bucket) {
  for (const [token, synonyms] of Object.entries(dict)) {
    for (const syn of synonyms) {
      const phrase = normalizeText(syn);
      if (!phrase) continue;
      let n;
      if (phrase.includes(' ')) n = hay.includes(phrase) ? 1 : 0;
      else n = hay.split(' ').filter((w) => w === phrase).length;
      if (n > 0) {
        const entry = bucket[token] ?? (bucket[token] = { score: 0, hits: [] });
        entry.score += n * weights;
        entry.hits.push(syn);
      }
    }
  }
}

/** Rank {token: {score,hits}} by score desc, then canonical order for ties. */
function rankHits(bucket, canonicalOrder) {
  return Object.entries(bucket)
    .map(([token, info]) => ({ token, ...info }))
    .sort((a, b) =>
      b.score - a.score ||
      canonicalOrder.indexOf(a.token) - canonicalOrder.indexOf(b.token),
    )
    .filter((x) => x.score > 0);
}

/** Resolve one source label (e.g. "Health & Fitness") to a canonical token. */
export function resolveLabel(label, byLabel, dict, order) {
  const norm = normalizeText(label);
  if (!norm) return null;
  if (byLabel.has(norm)) return byLabel.get(norm);
  // Fallback: run the label itself through the keyword dictionary.
  const bucket = {};
  scoreDictionary(dict, norm, 2, bucket);
  const ranked = rankHits(bucket, order);
  return ranked.length ? ranked[0].token : null;
}

/**
 * classify(rec) — reads schema fields plus optional internals:
 *   rec._categories = { subject:[], style:[], genre:[], type:[], terms:[] }
 * Mutates nothing; returns { industry, business_type, design_styles, theme,
 * tags, classification }.
 */
export function classify(rec) {
  const internals = rec._categories || {};
  const debug = { explicitIndustry: [], explicitStyles: [], industryScores: {}, styleScores: {}, themeSignal: '' };

  // --- 1. explicit source mapping -------------------------------------
  const explicitIndustries = [];
  const explicitTypes = [];
  const pushIndustry = (label, list) => {
    for (const item of list ?? []) {
      const token = resolveLabel(item, INDUSTRY_BY_LABEL, INDUSTRY_SYNONYMS, INDUSTRIES);
      if (token && token !== 'other') {
        explicitIndustries.push(token);
        debug.explicitIndustry.push(`${label}:${item}->${token}`);
      }
    }
  };
  const pushType = (label, list) => {
    for (const item of list ?? []) {
      const token = resolveLabel(item, INDUSTRY_BY_LABEL, INDUSTRY_SYNONYMS, INDUSTRIES);
      if (token && token !== 'other') {
        explicitTypes.push(token);
        debug.explicitIndustry.push(`${label}:${item}->${token}`);
      }
    }
  };
  pushIndustry('subject', internals.subject);
  pushIndustry('genre', internals.genre);
  pushIndustry('category', splitList(rec.category, ';'));
  pushType('type', internals.type);
  // Site format/type is a business-model signal, not the industry itself.
  // Only use it as the industry when no subject/genre/category exists.
  if (!explicitIndustries.length) explicitIndustries.push(...explicitTypes);
  // internals.terms (WP tags, detected keywords) are NOT explicit votes —
  // they feed keyword scoring through the tags haystack below instead.

  const explicitStyles = [];
  const pushStyle = (label, list) => {
    for (const item of list ?? []) {
      const token = resolveLabel(item, STYLE_BY_LABEL, STYLE_SYNONYMS, STYLES);
      if (token) {
        explicitStyles.push(token);
        debug.explicitStyles.push(`${label}:${item}->${token}`);
      }
    }
  };
  pushStyle('style', internals.style);
  // Source tags are explicit-ish: resolve but score them lower (done via dict).

  // --- 2. keyword scoring ----------------------------------------------
  const domain = normalizeDomain(rec.website) || normalizeDomain(rec.url);
  const hay = {
    name: normalizeText(rec.name),
    description: normalizeText(rec.description),
    category: normalizeText(rec.category),
    tags: normalizeText(splitList(rec.tags, ';').concat(internals.terms ?? [], internals.type ?? [], internals.platform ?? []).join(' ')),
    domain: normalizeText(domain),
    slug: normalizeText(rec.slug || domain || rec.name),
  };
  // Field weights: identity signals count more than prose.
  const FIELD_WEIGHTS = { name: 3, description: 1, category: 2, tags: 2, domain: 2, slug: 1 };
  const industryBucket = {};
  const styleBucket = {};
  for (const [field, text] of Object.entries(hay)) {
    scoreDictionary(INDUSTRY_SYNONYMS, text, FIELD_WEIGHTS[field], industryBucket);
    scoreDictionary(STYLE_SYNONYMS, text, FIELD_WEIGHTS[field], styleBucket);
  }
  debug.industryScores = Object.fromEntries(Object.entries(industryBucket).map(([k, v]) => [k, v.score]));
  debug.styleScores = Object.fromEntries(Object.entries(styleBucket).map(([k, v]) => [k, v.score]));

  // --- 3. industry + business_type ------------------------------------
  const ranked = rankHits(industryBucket, INDUSTRIES);
  // Explicit votes win; most-voted label beats a single stray mapping.
  const explicitVotes = new Map();
  for (const t of explicitIndustries) explicitVotes.set(t, (explicitVotes.get(t) ?? 0) + 2);
  for (const r of ranked) explicitVotes.set(r.token, (explicitVotes.get(r.token) ?? 0) + (r.score >= 2 ? 1 : 0));

  const sourceDefault = SOURCE_DEFAULT_INDUSTRY[rec.source] || '';
  let industry = 'other';
  const byExplicit = [...explicitVotes.entries()].sort((a, b) => b[1] - a[1]);
  if (byExplicit.length) industry = byExplicit[0][0];
  else if (ranked.length) industry = ranked[0].token;
  else if (sourceDefault) industry = sourceDefault;

  // business_type is the business-model facet: source type labels first
  // (agency, portfolio, ecommerce...), then the industry, then keyword hits.
  let businessTypes = [];
  const sourceBusinessType = SOURCE_BUSINESS_TYPE[rec.source];
  if (sourceBusinessType) businessTypes.push(sourceBusinessType);
  businessTypes.push(...explicitTypes);
  if (!businessTypes.includes(industry)) businessTypes.push(industry);
  for (const r of ranked) {
    if (businessTypes.length >= 3) break;
    if (!businessTypes.includes(r.token)) businessTypes.push(r.token);
  }
  businessTypes = [...new Set(businessTypes)].filter((t) => INDUSTRIES.includes(t)).slice(0, 3);
  if (!businessTypes.length) businessTypes = [industry];

  // --- 4. styles (explicit first, never invented) -----------------------
  let styles = [...new Set(explicitStyles)];
  for (const r of rankHits(styleBucket, STYLES)) {
    if (styles.length >= 4) break;
    if (!styles.includes(r.token)) styles.push(r.token);
  }
  styles = styles.filter((s) => STYLES.includes(s)).slice(0, 4);

  // --- 5. theme ---------------------------------------------------------
  let theme = normalizeText(rec.theme) === 'dark' || normalizeText(rec.theme) === 'light' || rec.theme === 'both' ? rec.theme : '';
  debug.themeSignal = theme || 'inferred';
  if (!theme) {
    const all = `${hay.name} ${hay.description} ${hay.category} ${hay.tags}`;
    const darkHit = THEME_WORDS.dark.some((w) => boundaryRe(normalizeText(w)).test(all));
    const lightHit = THEME_WORDS.light.some((w) => boundaryRe(normalizeText(w)).test(all));
    theme = darkHit && lightHit ? 'both' : darkHit ? 'dark' : lightHit ? 'light' : '';
  }

  // --- tags: source terms + detected keywords, max 12 -------------------
  const tagCandidates = [
    ...splitList(rec.tags, ';'),
    ...(internals.subject ?? []), ...(internals.style ?? []),
    ...(internals.type ?? []), ...(internals.platform ?? []),
    ...(internals.genre ?? []), ...(internals.terms ?? []),
  ]
    .map((t) => normalizeText(t))
    .filter((t) => t && t.length <= 40);
  const tags = [...new Set(tagCandidates)].slice(0, 12);

  return {
    industry,
    business_type: businessTypes.join(';'),
    design_styles: styles.join(';'),
    theme,
    tags: tags.join(';'),
    classification: debug,
  };
}

/**
 * Fill classification fields on a record in place, only where they are
 * still empty (safe to re-run; existing library records keep their values).
 * When `debug`, returns the classification debug object too.
 */
export function ensureClassified(rec, { debug = false } = {}) {
  // Always run the classifier so empty optional fields (styles, theme, tags)
  // can be backfilled on existing records. Non-empty curated values are kept.
  const result = classify(rec);
  if (!rec.industry) rec.industry = result.industry;
  if (!rec.business_type) rec.business_type = result.business_type;
  if (!rec.design_styles) rec.design_styles = result.design_styles;
  if (!rec.theme) rec.theme = result.theme;
  if (!rec.tags) rec.tags = result.tags;
  return { classification: debug ? result.classification : null };
}
