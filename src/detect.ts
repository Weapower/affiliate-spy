/**
 * Pure logic: recognizing affiliate links, networks, merchants and affiliate IDs.
 * No network access here, so everything is unit-testable.
 */

export interface Detection {
    network: string;
    /** Affiliate / publisher ID found in the link, when the network exposes one. */
    affiliateId: string | null;
    /** Merchant hint from the link itself (e.g. Amazon, or the brand's subdomain). */
    merchantHint: string | null;
}

const host = (u: URL) => u.hostname.toLowerCase().replace(/^www\./, '');
const hostIs = (u: URL, ...domains: string[]) => domains.some((d) => host(u) === d || host(u).endsWith(`.${d}`));
const param = (u: URL, ...names: string[]) => {
    for (const n of names) {
        for (const [k, v] of u.searchParams) if (k.toLowerCase() === n && v) return v;
    }
    return null;
};

export function parseUrl(raw: string, base?: string): URL | null {
    try {
        const u = new URL(raw.trim(), base);
        return u.protocol === 'http:' || u.protocol === 'https:' ? u : null;
    } catch {
        return null;
    }
}

/** Two-label registrable domain, with a few common two-part suffixes (co.uk, com.au...). */
export function registrableDomain(hostname: string): string {
    const h = hostname.toLowerCase().replace(/^www\./, '');
    const parts = h.split('.');
    if (parts.length <= 2) return h;
    const twoPart = /^(co|com|net|org|gov|ac|edu)\.[a-z]{2}$/;
    const last2 = parts.slice(-2).join('.');
    return twoPart.test(last2) ? parts.slice(-3).join('.') : last2;
}

/** "nordvpn.com" -> "Nordvpn". Readable brand name from a domain. */
export function brandFromDomain(domain: string): string {
    if (/^[\d.]+$/.test(domain) || domain.includes(':')) return domain;
    const name = registrableDomain(domain).split('.')[0];
    return name.charAt(0).toUpperCase() + name.slice(1);
}

const CJ_DOMAINS = [
    'anrdoezrs.net', 'dpbolvw.net', 'jdoqocy.com', 'kqzyfj.com', 'tkqlhce.com', 'qksrv.net', 'emjcd.com',
    'ftjcfx.com', 'lduhtrp.net', 'awltovhc.com', 'yceml.net', 'apmebf.com', 'afcyhf.com', 'tqlkg.com', 'pntra.com',
    'pntrs.com', 'pntrac.com', 'gopjn.com', 'jqoqocy.com',
];
const IMPACT_DOMAINS = ['sjv.io', 'pxf.io', 'ojrq.net', 'evyy.net', '7eer.net', 'r7ar.net', 'mvwh.net', 'i3f2.net', 'xvuslink.net', 'impact.com', 'impactradius.com'];

/** Hostnames of link shorteners and redirect services that must be followed to see the real destination. */
export const SHORTENERS = [
    'amzn.to', 'amzn.eu', 'amzn.com', 'a.co', 'geni.us', 'bit.ly', 'bitly.com', 'tinyurl.com', 'rebrand.ly', 'ow.ly', 'buff.ly',
    't.co', 'shorturl.at', 'cutt.ly', 'is.gd', 'rb.gy', 'go.magik.ly', 'linkly.link', 'lnkd.in', 'shrsl.com', 'shareasale.com',
    'clk.omgt3.com', 'tidd.ly', 'fave.co', 'howl.me', 'shop-links.co', 'shopstyle.it', 'liketk.it', 'rstyle.me', 'go.skimresources.com',
    'redirect.viglink.com', 'sovrn.co', 'tag.bio', 'hop.clickbank.net', 'snip.ly', 'kit.co', 'urlgeni.us', 'joinhoney.com',
];

/** Paths that bloggers use to hide ("cloak") affiliate links on their own domain. */
const CLOAK_PATH = /^\/(go|out|recommends?|refer|referral|visit|link|links|goto|aff|affiliate|partner|partners|deal|deals|try|get|click|r)\/[^/]+/i;

export function isShortener(u: URL): boolean {
    return SHORTENERS.some((d) => host(u) === d || host(u).endsWith(`.${d}`));
}

export function isCloakedPath(u: URL): boolean {
    return CLOAK_PATH.test(u.pathname);
}

/** "ref=" values that mark where a click came from, not an affiliate (e.g. ?ref=producthunt). */
const NOT_AFFILIATE_REF = /^(nav|navbar|footer|header|home|homepage|menu|sidebar|producthunt|product_hunt|hackernews|hn|twitter|x|github|reddit|facebook|linkedin|youtube|newsletter|email|blog|search|google|direct|internal|app|web|mobile|site|website|landing|banner|cta|button|top|bottom|logo|share|social|rss|feed|press|docs|readme|changelog)$/i;

/** Paths and words that hint a link is worth following even if nothing else matched. */
const TRACKING_HINT = /\/(track|aff_c|aff|ref|refer|partner|go|out|click|clk|redirect|redir)(\/|\.|$|\?)/i;
export function looksLikeTracking(u: URL): boolean {
    return TRACKING_HINT.test(u.pathname) || isShortener(u);
}

/**
 * Recognizes an affiliate link. Returns null for ordinary links.
 * Order matters: specific networks first, generic referral parameters last.
 */
export function detectAffiliate(u: URL): Detection | null {
    // Amazon Associates
    if (/(^|\.)amazon\.[a-z.]{2,6}$/.test(host(u))) {
        const tag = param(u, 'tag');
        if (tag) return { network: 'Amazon Associates', affiliateId: tag, merchantHint: 'Amazon' };
        return null;
    }
    if (hostIs(u, 'amzn.to', 'amzn.eu', 'a.co')) return { network: 'Amazon Associates', affiliateId: null, merchantHint: 'Amazon' };

    // Impact (also custom tracking domains using the /c/<publisher>/<ad>/<program> path)
    const impactPath = /^\/c\/(\d+)\/\d+\/\d+/.exec(u.pathname);
    if (hostIs(u, ...IMPACT_DOMAINS) || impactPath || param(u, 'irclickid', 'irgwc')) {
        const sub = host(u).split('.')[0];
        const hint = hostIs(u, ...IMPACT_DOMAINS) && sub && !IMPACT_DOMAINS.includes(host(u)) ? sub : null;
        return { network: 'Impact', affiliateId: impactPath?.[1] ?? null, merchantHint: hint ? brandFromDomain(hint) : null };
    }

    if (hostIs(u, 'shareasale.com', 'shareasale-analytics.com', 'shrsl.com')) {
        return { network: 'ShareASale', affiliateId: param(u, 'u', 'userid', 'afftrack'), merchantHint: null };
    }
    if (hostIs(u, ...CJ_DOMAINS)) return { network: 'CJ Affiliate', affiliateId: null, merchantHint: null };
    if (hostIs(u, 'awin1.com', 'zenaps.com', 'awin.com')) {
        return { network: 'Awin', affiliateId: param(u, 'awinaffid', 'affid'), merchantHint: null };
    }
    if (hostIs(u, 'linksynergy.com')) return { network: 'Rakuten Advertising', affiliateId: param(u, 'id'), merchantHint: null };
    if (hostIs(u, 'clickbank.net', 'clickbank.com')) {
        const sub = host(u).split('.');
        return { network: 'ClickBank', affiliateId: sub.length > 3 ? sub[0] : null, merchantHint: sub.length > 3 ? sub[1] : null };
    }
    if (hostIs(u, 'digistore24.com') && /\/redir\//.test(u.pathname)) {
        return { network: 'Digistore24', affiliateId: u.pathname.split('/')[3] ?? null, merchantHint: null };
    }
    if (hostIs(u, 'warriorplus.com') && /^\/o2\//.test(u.pathname)) return { network: 'WarriorPlus', affiliateId: null, merchantHint: null };
    if (/^jvz\d*\.com$/.test(host(u))) return { network: 'JVZoo', affiliateId: null, merchantHint: null };
    if (hostIs(u, 'rover.ebay.com', 'ebay.us') || (/(^|\.)ebay\.[a-z.]+$/.test(host(u)) && param(u, 'campid'))) {
        return { network: 'eBay Partner Network', affiliateId: param(u, 'campid'), merchantHint: 'eBay' };
    }
    if (hostIs(u, 'goto.walmart.com')) return { network: 'Walmart (Impact)', affiliateId: null, merchantHint: 'Walmart' };
    if (hostIs(u, 'goto.target.com')) return { network: 'Target (Impact)', affiliateId: null, merchantHint: 'Target' };
    if (hostIs(u, 'skimresources.com', 'skimlinks.com')) return { network: 'Skimlinks', affiliateId: param(u, 'id'), merchantHint: null };
    if (hostIs(u, 'viglink.com', 'sovrn.co')) return { network: 'Sovrn Commerce', affiliateId: param(u, 'key'), merchantHint: null };
    if (hostIs(u, 'geni.us', 'urlgeni.us')) return { network: 'Geniuslink', affiliateId: null, merchantHint: null };
    if (hostIs(u, 'rstyle.me', 'shopltk.com', 'liketk.it')) return { network: 'LTK (rewardStyle)', affiliateId: null, merchantHint: null };
    if (hostIs(u, 'gumroad.com') && /^\/a\/\d+/.test(u.pathname)) {
        return { network: 'Gumroad', affiliateId: u.pathname.split('/')[2] ?? null, merchantHint: null };
    }
    if (hostIs(u, 'booking.com') && param(u, 'aid')) return { network: 'Booking.com Affiliate', affiliateId: param(u, 'aid'), merchantHint: 'Booking.com' };

    // SaaS affiliate platforms identified by their URL parameter
    const fpr = param(u, 'fpr');
    if (fpr) return { network: 'FirstPromoter', affiliateId: fpr, merchantHint: null };
    const ps = param(u, 'ps_partner_key', 'ps_xid');
    if (ps) return { network: 'PartnerStack', affiliateId: param(u, 'ps_partner_key') ?? ps, merchantHint: null };
    const rfsn = param(u, 'rfsn');
    if (rfsn) return { network: 'Refersion', affiliateId: rfsn, merchantHint: null };
    const via = param(u, 'via');
    if (via) return { network: 'Rewardful', affiliateId: via, merchantHint: null };
    if (param(u, 'aff_id', 'affid', 'aff_sub', 'offer_id') && /aff_c|\/click/i.test(u.pathname)) {
        return { network: 'HasOffers / TUNE', affiliateId: param(u, 'aff_id', 'affid'), merchantHint: null };
    }

    // Generic referral parameters (in-house affiliate programs)
    const generic = param(u, 'ref', 'aff', 'affid', 'aff_id', 'affiliate', 'affiliate_id', 'affiliateid', 'refcode', 'ref_id', 'referral', 'referral_code', 'partner', 'partner_id', 'a_aid', 'afmc', 'irc', 'sscid', 'clickref');
    if (generic && !NOT_AFFILIATE_REF.test(generic)) return { network: 'In-house program', affiliateId: generic, merchantHint: null };
    const utmMedium = param(u, 'utm_medium');
    if (utmMedium && /affiliate|partner|referral/i.test(utmMedium)) {
        return { network: 'In-house program', affiliateId: param(u, 'utm_source', 'utm_campaign'), merchantHint: null };
    }
    return null;
}

/** youtube.com/redirect?q=..., google.com/url?q=..., l.facebook.com/l.php?u=... -> the real URL. */
export function unwrapRedirector(u: URL): URL {
    const h = host(u);
    let inner: string | null = null;
    if ((h === 'youtube.com' || h === 'm.youtube.com') && u.pathname === '/redirect') inner = param(u, 'q');
    else if (/^google\.[a-z.]+$/.test(h) && u.pathname === '/url') inner = param(u, 'q', 'url');
    else if (h === 'l.facebook.com' || h === 'l.instagram.com') inner = param(u, 'u');
    else if (h === 'out.reddit.com') inner = param(u, 'url');
    const parsed = inner ? parseUrl(inner) : null;
    return parsed ?? u;
}

/** Find http(s) URLs inside free text (video descriptions, JSON blobs in page scripts). */
export function extractUrlsFromText(text: string): string[] {
    const cleaned = text.replace(/\\u002[fF]/g, '/').replace(/\\\//g, '/').replace(/\\u0026/g, '&').replace(/&amp;/g, '&');
    const found = cleaned.match(/https?:\/\/[^\s"'<>\\)\]}]+/g) ?? [];
    return found.map((s) => s.replace(/[.,;:!?]+$/, ''));
}

/** Hosts that are never affiliate links: skip them to save time. */
const IGNORE_HOSTS = [
    'youtube.com', 'youtu.be', 'ytimg.com', 'ggpht.com', 'googlevideo.com', 'google.com', 'gstatic.com', 'googleapis.com',
    'googletagmanager.com', 'google-analytics.com', 'doubleclick.net', 'facebook.com', 'fbcdn.net', 'instagram.com', 'twitter.com',
    'x.com', 'tiktok.com', 'linkedin.com', 'pinterest.com', 'reddit.com', 'wikipedia.org', 'w3.org', 'schema.org', 'gravatar.com',
    'wp.com', 'wordpress.org', 'cloudflare.com', 'cloudfront.net', 'jsdelivr.net', 'unpkg.com', 'fonts.net', 'typekit.net',
    'linktr.ee', 'beacons.ai', 'stan.store', 'apple.com', 'spotify.com', 'twitch.tv', 'discord.gg', 'discord.com', 'patreon.com',
];
export function isIgnoredHost(u: URL): boolean {
    return IGNORE_HOSTS.some((d) => host(u) === d || host(u).endsWith(`.${d}`));
}

/** Link-in-bio services: read one page, don't crawl. */
const LINK_IN_BIO = [
    'linktr.ee', 'beacons.ai', 'stan.store', 'bio.link', 'lnk.bio', 'campsite.bio', 'tap.bio', 'snipfeed.co', 'komi.io', 'hoo.be',
    'msha.ke', 'linkin.bio', 'solo.to', 'allmylinks.com', 'linkbio.co', 'withkoji.com', 'koji.to', 'carrd.co', 'bento.me',
    'linkpop.com', 'shor.by', 'taplink.cc', 'direct.me', 'flowcode.com', 'liinks.co', 'later.com',
];

export type SourceType = 'website' | 'youtube-channel' | 'youtube-video' | 'link-in-bio';

export function classifySource(u: URL): SourceType {
    const h = host(u);
    if (h === 'youtube.com' || h === 'm.youtube.com' || h === 'youtu.be') {
        if (h === 'youtu.be' || u.pathname.startsWith('/watch') || u.pathname.startsWith('/shorts/')) return 'youtube-video';
        return 'youtube-channel';
    }
    if (LINK_IN_BIO.some((d) => h === d || h.endsWith(`.${d}`))) return 'link-in-bio';
    return 'website';
}

/** Name to show for the merchant behind a link. */
export function merchantName(detection: Detection | null, finalUrl: URL | null, original: URL): string {
    if (detection?.merchantHint) return detection.merchantHint;
    const candidate = finalUrl ?? original;
    // A final URL still on a network's own domain tells us nothing about the brand.
    if (finalUrl && detection && isNetworkDomain(finalUrl)) return 'Unknown merchant';
    return brandFromDomain(candidate.hostname);
}

export function isNetworkDomain(u: URL): boolean {
    return (
        hostIs(u, ...CJ_DOMAINS, ...IMPACT_DOMAINS, 'shareasale.com', 'shrsl.com', 'awin1.com', 'linksynergy.com', 'clickbank.net', 'skimresources.com', 'viglink.com', 'geni.us') ||
        isShortener(u)
    );
}
