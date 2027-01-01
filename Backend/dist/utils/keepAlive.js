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
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 30_000);
    try {
        const res = await fetch(url, {
            method: 'GET',
            signal: controller.signal,
            headers: { 'User-Agent': 'drew-keep-alive/1.0' },
        });
        const ms = Date.now() - start;
        console.log(`[keep-alive] ${new Date().toISOString()} GET ${url} -> ${res.status} (${ms}ms)`);
        return res.ok;
    }
    catch (err) {
        const ms = Date.now() - start;
        const message = err instanceof Error ? err.message : String(err);
        console.error(`[keep-alive] ${new Date().toISOString()} FAILED ${url} (${ms}ms): ${message}`);
        return false;
    }
    finally {
        clearTimeout(timeout);
    }
}
export function startKeepAlive() {
    const url = resolveHealthUrl();
    if (!url)
        return null;
    console.log(`[keep-alive] Enabled automatically for ${url} (every 14 min).`);
    const timer = setInterval(() => {
        void pingBackend(url);
    }, INTERVAL_MS);
    timer.unref?.();
    return timer;
}
//# sourceMappingURL=keepAlive.js.map