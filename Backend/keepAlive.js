import 'dotenv/config';

const INTERVAL_MS = 14 * 60 * 1000; // 14 minutes

function resolveHealthUrl() {
  if (process.env.KEEP_ALIVE_URL?.trim()) {
    return process.env.KEEP_ALIVE_URL.trim();
  }
  if (process.env.RENDER_EXTERNAL_URL?.trim()) {
    return `${process.env.RENDER_EXTERNAL_URL.trim().replace(/\/+$/, '')}/api/health`;
  }
  if (process.env.BACKEND_URL?.trim()) {
    return `${process.env.BACKEND_URL.trim().replace(/\/+$/, '')}/api/health`;
  }
  return null;
}

export async function pingBackend(url) {
  const start = Date.now();
  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    const res = await fetch(url, {
      method: 'GET',
      signal: controller.signal,
      headers: { 'User-Agent': 'drew-keep-alive/1.0' },
    });
    clearTimeout(timeout);
    const ms = Date.now() - start;
    console.log(`[keep-alive] ${new Date().toISOString()} GET ${url} -> ${res.status} (${ms}ms)`);
    return res.ok;
  } catch (err) {
    const ms = Date.now() - start;
    const message = err instanceof Error ? err.message : String(err);
    console.error(`[keep-alive] ${new Date().toISOString()} FAILED ${url} (${ms}ms): ${message}`);
    return false;
  }
}

export function startKeepAlive(explicitUrl) {
  const url = explicitUrl || resolveHealthUrl();
  if (!url) {
    console.warn(
      '[keep-alive] Skipped: set KEEP_ALIVE_URL, BACKEND_URL, or RENDER_EXTERNAL_URL to enable.'
    );
    return null;
  }

  console.log(`[keep-alive] Pinging ${url} every 14 minutes.`);
  const timer = setInterval(() => {
    void pingBackend(url);
  }, INTERVAL_MS);
  // Allow Node to exit cleanly if nothing else is running
  timer.unref?.();
  return timer;
}

// Run standalone via `node keepAlive.js`
const isDirectRun =
  typeof process.argv[1] === 'string' && process.argv[1].endsWith('keepAlive.js');

if (isDirectRun) {
  const url = process.argv[2] || resolveHealthUrl();
  if (!url) {
    console.error(
      'Usage: node keepAlive.js <https://your-backend.onrender.com/api/health>\n' +
        '   or: set KEEP_ALIVE_URL (or RENDER_EXTERNAL_URL / BACKEND_URL) in .env'
    );
    process.exit(1);
  }
  console.log(`[keep-alive] Started standalone cron targeting ${url} (every 14 min).`);
  void pingBackend(url);
  setInterval(() => {
    void pingBackend(url);
  }, INTERVAL_MS);
}
