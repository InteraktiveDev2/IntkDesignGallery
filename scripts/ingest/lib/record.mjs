/**
 * Canonical record schema for design-md-library JSONL.
 *
 * newRecord() builds a full record with every field present in the exact
 * column order of Data/design-md-library.csv, applying the "unknown"
 * defaults mandated for ingested records. Internal helper fields (prefixed
 * with "_") carry source-category context for the classifier and are
 * stripped before anything is written to disk.
 */

export const SCHEMA_FIELDS = [
  'id', 'name', 'slug', 'source', 'sources', 'url', 'alt_urls', 'website',
  'image_url', 'image_hires', 'video_url', 'category', 'industry',
  'business_type', 'design_type', 'design_styles', 'theme', 'tags', 'fonts',
  'color_count', 'colors_hex', 'color_primary', 'colors_json', 'spacing_json',
  'components_count', 'dos_count', 'donts_count', 'description',
  'has_design_md', 'design_md_file', 'design_md_bytes',
];

/** Defaults for fields the ingesters cannot know (no design.md yet). */
const DEFAULTS = {
  id: '',
  name: '',
  slug: '',
  source: '',
  sources: '',
  url: '',
  alt_urls: '',
  website: '',
  image_url: '',
  image_hires: '',
  video_url: '',
  category: '',
  industry: '',
  business_type: '',
  design_type: '',
  design_styles: '',
  theme: '',
  tags: '',
  fonts: '',
  color_count: 0,
  colors_hex: '',
  color_primary: '',
  colors_json: '[]',
  spacing_json: '{}',
  components_count: 0,
  dos_count: 0,
  donts_count: 0,
  description: '',
  has_design_md: 'no',
  design_md_file: '',
  design_md_bytes: 0,
};

/** Build a record in canonical field order; `base` overrides defaults. */
export function newRecord(base = {}) {
  const rec = {};
  for (const field of SCHEMA_FIELDS) {
    rec[field] = base[field] !== undefined && base[field] !== null ? base[field] : DEFAULTS[field];
  }
  // Internal fields survive only until JSONL write time (stripped there).
  for (const [k, v] of Object.entries(base)) {
    if (k.startsWith('_')) rec[k] = v;
  }
  return rec;
}

/** Remove "_"-prefixed internal helper keys. Returns a new object. */
export function stripInternal(rec) {
  const out = {};
  for (const field of SCHEMA_FIELDS) out[field] = rec[field];
  return out;
}

/** True when a field is empty enough to be filled from another record. */
export function isEmptyField(value) {
  if (value === undefined || value === null) return true;
  if (typeof value === 'number') return value === 0;
  const s = String(value).trim();
  return s === '' || s === '[]' || s === '{}' || s === '0';
}

/** Split a delimited string list, trimming and dropping empties. */
export function splitList(value, sep = ';') {
  if (!value || typeof value !== 'string') return [];
  const seen = new Set();
  const out = [];
  for (const part of value.split(sep)) {
    const token = part.trim();
    if (token && !seen.has(token)) {
      seen.add(token);
      out.push(token);
    }
  }
  return out;
}
