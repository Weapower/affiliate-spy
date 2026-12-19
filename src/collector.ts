/**
 * Turns raw links found on pages and in video descriptions into affiliate findings,
 * and aggregates them into a ranking of programs per competitor.
 */
import {
    classifySource,
    detectAffiliate,
    isCloakedPath,
    isIgnoredHost,
    isNetworkDomain,
    isShortener,
    looksLikeTracking,
    merchantName,
    parseUrl,
    registrableDomain,
    unwrapRedirector,
    type Detection,
    type SourceType,
} from './detect.js';
import type { Resolver } from './resolve.js';

export interface Source {
    key: string;
    input: string;
    type: SourceType;
    name: string;
    domain: string;
    analyzed: number;
    failed: string[];
}

export interface Finding {
    source: string;
    sourceType: SourceType;
    foundOn: string;
    foundOnTitle: string;
    link: string;
    finalUrl: string;
    redirectHops: number;
    network: string;
    merchant: string;
    affiliateId: string | null;
    note: string | null;
}

export interface Program {
    merchant: string;
    network: string;
    mentions: number;
    links: number;
    affiliateIds: string[];
    pages: { url: string; title: string }[];
    exampleLink: string;
}

const CLOAKED_NETWORK = 'Cloaked link (network hidden)';

export function makeSource(input: string): Source | null {
    const u = parseUrl(input.includes('://') ? input : `https://${input}`);
    if (!u) return null;
    const type = classifySource(u);
    const domain = registrableDomain(u.hostname);
    const key = type === 'website' ? domain : `${u.hostname}${u.pathname}`.replace(/\/+$/, '').toLowerCase();
    const name = type === 'website' ? domain : type === 'link-in-bio' ? `${u.hostname}${u.pathname}`.replace(/\/+$/, '') : u.toString();
    return { key, input: u.toString(), type, name, domain, analyzed: 0, failed: [] };
}

export class Collector {
    readonly findings: Finding[] = [];
    private seen = new Set<string>();

    constructor(
        private readonly resolver: Resolver | null,
        private readonly followRedirects: boolean,
    ) {}

    /** Analyze every candidate link found on one page or in one video description. */
    async processLinks(source: Source, foundOn: string, foundOnTitle: string, rawLinks: string[]): Promise<Finding[]> {
        const unique = [...new Set(rawLinks)];
        const results = await Promise.all(unique.map((raw) => this.processOne(source, foundOn, foundOnTitle, raw)));
        const found = results.filter((f): f is Finding => f !== null);
        this.findings.push(...found);
        return found;
    }

    private async processOne(source: Source, foundOn: string, foundOnTitle: string, raw: string): Promise<Finding | null> {
        const parsed = parseUrl(raw, foundOn);
        if (!parsed) return null;
        const u = unwrapRedirector(parsed);
        u.hash = '';
        if (isIgnoredHost(u)) return null;

        const internal = registrableDomain(u.hostname) === source.domain;
        const cloaked = internal && isCloakedPath(u);
        if (internal && !cloaked) return null;

        const dedupeKey = `${source.key}|${foundOn}|${u.toString()}`;
        if (this.seen.has(dedupeKey)) return null;
        this.seen.add(dedupeKey);

        let detection: Detection | null = detectAffiliate(u);
        const shouldFollow =
            this.followRedirects &&
            this.resolver &&
            (cloaked || isShortener(u) || (detection !== null && detection.merchantHint === null) || (detection === null && looksLikeTracking(u)));

        let finalUrl = u;
        let hops = 0;
        let note: string | null = null;
        if (shouldFollow && this.resolver) {
            const res = await this.resolver.resolve(u.toString());
            hops = res.chain.length - 1;
            const last = parseUrl(res.finalUrl);
            if (last) finalUrl = last;
            // Use the first hop that reveals a network; keep extra details from later hops.
            for (const step of res.chain.slice(1)) {
                const su = parseUrl(step);
                const d = su ? detectAffiliate(su) : null;
                if (!d) continue;
                if (!detection) detection = d;
                else {
                    detection = {
                        network: detection.network === 'In-house program' || detection.network === 'Geniuslink' ? d.network : detection.network,
                        affiliateId: detection.affiliateId ?? d.affiliateId,
                        merchantHint: detection.merchantHint ?? d.merchantHint,
                    };
                }
            }
        }

        if (!detection) {
            // A cloaked /go/ link that leaves the site is almost always an affiliate link.
            if (cloaked && registrableDomain(finalUrl.hostname) !== source.domain) {
                detection = { network: CLOAKED_NETWORK, affiliateId: null, merchantHint: null };
            } else {
                return null;
            }
        }

        let merchant = merchantName(detection, finalUrl.toString() === u.toString() ? null : finalUrl, u);
        if (merchant === 'Unknown merchant' || (isNetworkDomain(finalUrl) && !detection.merchantHint)) {
            merchant = 'Unknown merchant';
            note ??= 'The final shop could not be seen (the network blocked automated visits).';
        }

        return {
            source: source.name,
            sourceType: source.type,
            foundOn,
            foundOnTitle,
            link: u.toString(),
            finalUrl: finalUrl.toString(),
            redirectHops: hops,
            network: detection.network,
            merchant,
            affiliateId: detection.affiliateId,
            note,
        };
    }

    /** Ranking of programs for one source: most mentions (pages or videos) first. */
    programsFor(sourceName: string): Program[] {
        const map = new Map<string, Program>();
        for (const f of this.findings.filter((x) => x.source === sourceName)) {
            const key = `${f.merchant}|${f.network}`;
            let p = map.get(key);
            if (!p) {
                p = { merchant: f.merchant, network: f.network, mentions: 0, links: 0, affiliateIds: [], pages: [], exampleLink: f.link };
                map.set(key, p);
            }
            p.links += 1;
            if (!p.pages.some((pg) => pg.url === f.foundOn)) {
                p.mentions += 1;
                if (p.pages.length < 10) p.pages.push({ url: f.foundOn, title: f.foundOnTitle });
            }
            if (f.affiliateId && !p.affiliateIds.includes(f.affiliateId) && p.affiliateIds.length < 5) p.affiliateIds.push(f.affiliateId);
        }
        return [...map.values()].sort((a, b) => b.mentions - a.mentions || b.links - a.links || a.merchant.localeCompare(b.merchant));
    }

    networkTotals(): { network: string; links: number; merchants: number }[] {
        const map = new Map<string, { links: number; merchants: Set<string> }>();
        for (const f of this.findings) {
            const e = map.get(f.network) ?? { links: 0, merchants: new Set<string>() };
            e.links += 1;
            e.merchants.add(f.merchant);
            map.set(f.network, e);
        }
        return [...map.entries()]
            .map(([network, e]) => ({ network, links: e.links, merchants: e.merchants.size }))
            .sort((a, b) => b.links - a.links);
    }
}
