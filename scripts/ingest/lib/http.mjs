/**
 * Zero-dependency HTTP helpers built on curl.
 *
 * Several target galleries reject node's TLS fingerprint (403 / hangs) but
 * accept curl with a desktop Chrome User-Agent, so every request goes through
 * curlText(). It adds retries with exponential backoff for 429/5xx and
 * transport errors, optional response caching keyed by sha1 of the request,
 * and small polite delays to stay friendly to the servers we scrape.
 */
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { createHash } from 'node:crypto';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import path from 'node:path';

const execFileP = promisify(execFile);

export const CHROME_UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36';

// Separator used to split the body from curl's %{http_code} write-out.
// Chosen so it can never occur inside real HTML/JSON payloads.
const STATUS_MARK = '\n@@HTTP_STATUS@@';

export function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

/** Base delay + random jitter between page/detail requests. */
export async function politeDelay(baseMs = 250, jitterMs = 300) {
  await sleep(baseMs + Math.floor(Math.random() * jitterMs));
}

export function sha1(str) {
  return createHash('sha1').update(str).digest('hex');
}

export function makeCacheKey(method, url, data) {
  return sha1(`${method}\n${url}\n${data ?? ''}`);
}

/**
 * Fetch a URL with curl and return { status, body } (body always utf8 text).
 *
 * Retries on 429 / 5xx / transport errors with exponential backoff. When
 * cacheDir is provided, successful responses are cached on disk and reused
 * across runs, which makes re-runs cheap and deterministic.
 */
export async function curlText(url, opts = {}) {
  const {
    method = 'GET',
    headers = {},
    data = null,
    timeoutMs = 30000,
    retries = 3,
    retryBaseMs = 400,
    cacheDir = null,
    noCache = false,
    maxBufferBytes = 64 * 1024 * 1024,
  } = opts;

  let cachePath = null;
  if (cacheDir) {
    cachePath = path.join(cacheDir, `${makeCacheKey(method, url, data)}.json`);
    if (!noCache) {
      try {
        const hit = JSON.parse(await readFile(cachePath, 'utf8'));
        if (hit && typeof hit.status === 'number' && hit.status >= 200 && hit.status < 300) {
          return { status: hit.status, body: hit.body };
        }
      } catch {
        /* cache miss — fall through to network */
      }
    }
  }

  const args = [
    '-sS',
    '--compressed',
    '--location',
    '--max-time', String(Math.ceil(timeoutMs / 1000)),
    '-A', CHROME_UA,
    '-w', `${STATUS_MARK}%{http_code}`,
  ];
  if (method !== 'GET') args.push('-X', method);
  for (const [name, value] of Object.entries(headers)) args.push('-H', `${name}: ${value}`);
  if (data != null) args.push('--data-binary', data);
  args.push(url);

  let lastErr = null;
  let lastResult = null;
  for (let attempt = 0; attempt <= retries; attempt++) {
    if (attempt > 0) {
      await sleep(retryBaseMs * 2 ** (attempt - 1) + Math.floor(Math.random() * 250));
    }
    try {
      const { stdout } = await execFileP('curl', args, { maxBuffer: maxBufferBytes });
      const markIdx = stdout.lastIndexOf(STATUS_MARK);
      if (markIdx === -1) throw new Error(`curl reported no status for ${url}`);
      const status = Number(stdout.slice(markIdx + STATUS_MARK.length).trim());
      const body = stdout.slice(0, markIdx);
      lastResult = { status, body };
      // Respect rate limits and transient server errors: retry, then give up
      // and let the caller decide how to handle the non-2xx result.
      if (status === 429 || status >= 500) {
        lastErr = new Error(`HTTP ${status} for ${url}`);
        continue;
      }
      if (cachePath && status >= 200 && status < 300) {
        await mkdir(path.dirname(cachePath), { recursive: true });
        await writeFile(cachePath, JSON.stringify({ status, body }), 'utf8');
      }
      return { status, body };
    } catch (err) {
      lastErr = err instanceof Error ? err : new Error(String(err));
    }
  }
  if (lastResult) return lastResult;
  throw new Error(`${lastErr?.message ?? 'request failed'} for ${url}`);
}

/**
 * Run async fn(items[i], i) with at most `limit` in flight, preserving order.
 */
export async function mapLimit(items, limit, fn) {
  const results = new Array(items.length);
  let cursor = 0;
  const workerCount = Math.max(1, Math.min(limit, items.length));
  const workers = Array.from({ length: workerCount }, async () => {
    while (true) {
      const idx = cursor++;
      if (idx >= items.length) return;
      results[idx] = await fn(items[idx], idx);
    }
  });
  await Promise.all(workers);
  return results;
}
