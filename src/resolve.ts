/**
 * Follows a link through its redirects (HTTP 3xx, meta refresh, simple JavaScript
 * redirects) to reveal where shortened and cloaked affiliate links really go.
 */

export interface Resolution {
    chain: string[];
    finalUrl: string;
    status: number | null;
    error: string | null;
}

const UA =
    'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36';

const PRIVATE_HOST = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|169\.254\.|0\.|\[?::1\]?$)|\.(local|internal|localhost)$/i;

function isAllowed(u: URL): boolean {
    if (process.env.ALLOW_PRIVATE_HOSTS === '1') return true;
    return !PRIVATE_HOST.test(u.hostname);
}

/** Meta refresh or a simple JavaScript redirect in the first part of an HTML page. */
export function findHtmlRedirect(html: string): string | null {
    const meta = /<meta[^>]+http-equiv=["']?refresh["']?[^>]*content=["'][^"']*?url=([^"'>\s]+)/i.exec(html);
    if (meta) return meta[1].replace(/&amp;/g, '&');
    // JavaScript redirects only count on small interstitial pages, not on full websites.
    if (html.length > 20_000) return null;
    const js = /(?:window\.|document\.|top\.)?location(?:\.href)?\s*=\s*["']([^"']+)["']|location\.replace\(\s*["']([^"']+)["']\s*\)/i.exec(html);
    if (js) return (js[1] ?? js[2]).replace(/\\\//g, '/');
    return null;
}

class Limiter {
    private active = 0;
    private queue: (() => void)[] = [];
    constructor(private readonly max: number) {}
    async run<T>(fn: () => Promise<T>): Promise<T> {
        if (this.active >= this.max) await new Promise<void>((r) => this.queue.push(r));
        this.active++;
        try {
            return await fn();
        } finally {
            this.active--;
            this.queue.shift()?.();
        }
    }
}

export class Resolver {
    private cache = new Map<string, Promise<Resolution>>();
    private limiter: Limiter;
    resolvedCount = 0;

    constructor(
        private readonly maxHops = 8,
        concurrency = 10,
        private readonly timeoutMs = 12_000,
    ) {
        this.limiter = new Limiter(concurrency);
    }

    resolve(url: string): Promise<Resolution> {
        let p = this.cache.get(url);
        if (!p) {
            p = this.limiter.run(() => this.follow(url));
            this.cache.set(url, p);
        }
        return p;
    }

    private async follow(start: string): Promise<Resolution> {
        this.resolvedCount++;
        const chain = [start];
        let current = start;
        let status: number | null = null;
        for (let hop = 0; hop < this.maxHops; hop++) {
            let u: URL;
            try {
                u = new URL(current);
            } catch {
                return { chain, finalUrl: current, status, error: 'invalid URL' };
            }
            if (!isAllowed(u)) return { chain, finalUrl: current, status, error: 'private address not followed' };
            let res: Response;
            try {
                res = await fetch(current, {
                    method: 'GET',
                    redirect: 'manual',
                    headers: { 'User-Agent': UA, Accept: 'text/html,application/xhtml+xml,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' },
                    signal: AbortSignal.timeout(this.timeoutMs),
                });
            } catch (err) {
                return { chain, finalUrl: current, status, error: (err as Error).message || 'request failed' };
            }
            status = res.status;
            const location = res.headers.get('location');
            if (status >= 300 && status < 400 && location) {
                await res.body?.cancel().catch(() => undefined);
                let next: string;
                try {
                    next = new URL(location, current).toString();
                } catch {
                    return { chain, finalUrl: current, status, error: 'bad redirect' };
                }
                if (chain.includes(next)) return { chain, finalUrl: next, status, error: 'redirect loop' };
                chain.push(next);
                current = next;
                continue;
            }
            const type = res.headers.get('content-type') ?? '';
            if (status < 400 && type.includes('html')) {
                const html = await readStart(res, 150_000);
                const target = findHtmlRedirect(html);
                if (target) {
                    try {
                        const next = new URL(target, current).toString();
                        if (!chain.includes(next)) {
                            chain.push(next);
                            current = next;
                            continue;
                        }
                    } catch {
                        /* not a usable URL */
                    }
                }
            } else {
                await res.body?.cancel().catch(() => undefined);
            }
            return { chain, finalUrl: current, status, error: null };
        }
        return { chain, finalUrl: current, status, error: 'too many redirects' };
    }
}

async function readStart(res: Response, maxBytes: number): Promise<string> {
    if (!res.body) return '';
    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    try {
        while (size < maxBytes) {
            const { done, value } = await reader.read();
            if (done || !value) break;
            chunks.push(value);
            size += value.length;
        }
    } finally {
        await reader.cancel().catch(() => undefined);
    }
    return Buffer.concat(chunks).toString('utf8');
}
