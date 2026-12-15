/**
 * Source registry: every ingestable gallery plus merge-priority metadata.
 *
 * PRIORITY decides which record wins on dedupe (lower = stronger), after
 * "existing library record" which always wins. ecomm.design is registered
 * but disabled: it serves Cloudflare 403 to curl/fetch and its Playwright
 * scraper is out of scope for this task.
 */
import siteinspire from './siteinspire.mjs';
import landbook from './landbook.mjs';
import lapa from './lapa.mjs';
import httpster from './httpster.mjs';
import minimalgallery from './minimalgallery.mjs';
import saaslandingpage from './saaslandingpage.mjs';
import webdesigninspiration from './webdesigninspiration.mjs';

export const SOURCES = [
  siteinspire,
  landbook,
  lapa,
  httpster,
  minimalgallery,
  saaslandingpage,
  webdesigninspiration,
  {
    key: 'ecomm-design',
    label: 'ecomm.design',
    disabled: true,
    note: 'Cloudflare 403 for curl/node fetch; needs a browser-based scraper (deferred).',
    async *run() { throw new Error('ecomm.design ingest is disabled'); },
  },
];

/** Dedupe/merge priority — lower number wins as the kept record. */
export const PRIORITY = {
  existing: 0,
  siteinspire: 1,
  landbook: 2,
  lapa: 3,
  httpster: 4,
  minimalgallery: 5,
  saaslandingpage: 6,
  'webdesign-inspiration': 7,
};

export function priorityOf(rec) {
  if (PRIORITY[rec.source] !== undefined) return PRIORITY[rec.source];
  return rec.id?.toString().startsWith('dmd_') ? PRIORITY.existing : 99;
}

export function enabledSources() {
  return SOURCES.filter((s) => !s.disabled);
}

/** Resolve --source value ('all' or a registry key) to adapter objects. */
export function resolveSources(arg) {
  if (!arg || arg === 'all') return enabledSources();
  const found = SOURCES.filter((s) => s.key === arg || s.label === arg);
  if (!found.length) {
    const keys = SOURCES.map((s) => s.key + (s.disabled ? ' (disabled)' : '')).join(', ');
    throw new Error(`Unknown source "${arg}". Available: all, ${keys}`);
  }
  return found.filter((s) => !s.disabled);
}
