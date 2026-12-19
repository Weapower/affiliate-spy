import { Actor, log } from 'apify';
import { CheerioCrawler, type RequestOptions } from 'crawlee';

import { Collector, makeSource, type Source } from './collector.js';
import { extractUrlsFromText, isCloakedPath, parseUrl } from './detect.js';
import { renderReport } from './report.js';
import { Resolver } from './resolve.js';
import { CHARGE_EVENT } from './config.js';
import { YT_HEADERS, channelIdFromHtml, channelIdFromUrl, channelNameFromHtml, parseRss, rssUrl, videoFromHtml, type Video } from './youtube.js';

interface Input {
    startUrls: { url: string }[];
    maxPagesPerSite?: number;
    maxVideosPerChannel?: number;
    followRedirects?: boolean;
    maxConcurrency?: number;
    showPoweredBy?: boolean;
    proxyConfiguration?: { useApifyProxy?: boolean; apifyProxyGroups?: string[]; proxyUrls?: string[] };
}

const FILE_EXCLUDE = ['**/*.{pdf,jpg,jpeg,png,gif,webp,svg,ico,zip,gz,mp3,mp4,mov,webm,doc,docx,xls,xlsx,ppt,pptx,csv,xml,json,rss}', '**/wp-json/**', '**/feed/**', '**/wp-admin/**', '**/cart/**', '**/checkout/**', '**/my-account/**', '**/tag/**', '**/author/**'];

await Actor.init();

const input = (await Actor.getInput<Input>()) ?? ({} as Input);
const maxPagesPerSite = Math.max(1, Math.min(input.maxPagesPerSite ?? 20, 2000));
const maxVideos = Math.max(1, Math.min(input.maxVideosPerChannel ?? 15, 15));
const followRedirects = input.followRedirects ?? true;

const sources = new Map<string, Source>();
for (const { url } of input.startUrls ?? []) {
    if (!url) continue;
    const s = makeSource(url);
    if (!s) {
        log.warning(`Skipping invalid URL: ${url}`);
        continue;
    }
    if (!sources.has(s.key)) sources.set(s.key, s);
}
if (sources.size === 0) await Actor.fail('Please provide at least one competitor URL (website, YouTube channel or video, or link-in-bio page).');

const resolver = followRedirects ? new Resolver(8, 10) : null;
const collector = new Collector(resolver, followRedirects);
const proxyConfiguration = input.proxyConfiguration ? await Actor.createProxyConfiguration(input.proxyConfiguration) : undefined;
const pagesQueued = new Map<string, number>();
let stopped = false;

/** Charge one analyzed page or video. Returns false when the user's spending limit is reached. */
async function chargeOne(): Promise<boolean> {
    try {
        const r = await Actor.charge({ eventName: CHARGE_EVENT });
        if (r?.eventChargeLimitReached) {
            stopped = true;
            log.warning('Maximum cost per run reached, stopping.');
            await crawler.autoscaledPool?.abort();
            return false;
        }
    } catch (err) {
        log.debug(`Charging skipped: ${(err as Error).message}`);
    }
    return true;
}

async function analyze(source: Source, foundOn: string, title: string, links: string[]): Promise<void> {
    if (stopped || !(await chargeOne())) return;
    source.analyzed += 1;
    const found = await collector.processLinks(source, foundOn, title, links);
    if (found.length) await Actor.pushData(found);
    log.info(`${source.name}: ${found.length} affiliate link(s) on ${foundOn}`);
}

async function analyzeVideos(source: Source, videos: Video[]): Promise<void> {
    for (const v of videos.slice(0, maxVideos)) {
        if (stopped) return;
        await analyze(source, v.url, v.title, extractUrlsFromText(v.description));
    }
}

const crawler: CheerioCrawler = new CheerioCrawler({
    proxyConfiguration,
    maxConcurrency: input.maxConcurrency ?? 10,
    maxRequestRetries: 2,
    requestHandlerTimeoutSecs: 300,
    additionalMimeTypes: ['application/atom+xml', 'application/xml', 'text/xml', 'application/rss+xml'],
    async requestHandler({ request, $, body, enqueueLinks }) {
        const source = sources.get(request.userData.sourceKey as string);
        if (!source || stopped) return;
        const html = body.toString();

        switch (request.label) {
            case 'YT_CHANNEL': {
                const channelId = channelIdFromHtml(html);
                const name = channelNameFromHtml(html);
                if (name) source.name = name;
                if (!channelId) {
                    source.failed.push(`${request.url} (channel ID not found)`);
                    return;
                }
                await crawler.addRequests([{ url: rssUrl(channelId), label: 'YT_RSS', headers: YT_HEADERS, userData: { sourceKey: source.key } }]);
                return;
            }
            case 'YT_RSS': {
                const { channelName, videos } = parseRss(html);
                if (channelName && source.name.startsWith('http')) source.name = channelName;
                if (videos.length === 0) source.failed.push(`${request.url} (no videos in feed)`);
                await analyzeVideos(source, videos);
                return;
            }
            case 'YT_VIDEO': {
                const video = videoFromHtml(html, request.url);
                if (!video) {
                    source.failed.push(`${request.url} (description not found)`);
                    return;
                }
                source.name = video.title || source.name;
                await analyzeVideos(source, [video]);
                return;
            }
            case 'BIO': {
                const links = $('a[href]').map((_, a) => $(a).attr('href')).get();
                links.push(...extractUrlsFromText(html));
                await analyze(source, request.loadedUrl ?? request.url, $('title').text().trim(), links);
                return;
            }
            default: {
                const links = $('a[href], area[href], [data-href], [data-url]')
                    .map((_, el) => $(el).attr('href') ?? $(el).attr('data-href') ?? $(el).attr('data-url'))
                    .get();
                await analyze(source, request.loadedUrl ?? request.url, $('title').text().trim(), links);
                await enqueueLinks({
                    strategy: 'same-domain',
                    exclude: FILE_EXCLUDE,
                    label: 'WEB',
                    userData: { sourceKey: source.key },
                    transformRequestFunction: (req) => {
                        const u = parseUrl(req.url);
                        if (!u || isCloakedPath(u)) return false;
                        const n = pagesQueued.get(source.key) ?? 0;
                        if (n >= maxPagesPerSite) return false;
                        pagesQueued.set(source.key, n + 1);
                        return req;
                    },
                });
            }
        }
    },
    failedRequestHandler({ request }, error) {
        const source = sources.get(request.userData.sourceKey as string);
        log.warning(`Could not read ${request.url}: ${error.message}`);
        source?.failed.push(request.url);
    },
});

const startRequests: RequestOptions[] = [];
for (const s of sources.values()) {
    const u = new URL(s.input);
    const userData = { sourceKey: s.key };
    if (s.type === 'youtube-channel') {
        const id = channelIdFromUrl(u);
        startRequests.push(id ? { url: rssUrl(id), label: 'YT_RSS', headers: YT_HEADERS, userData } : { url: s.input, label: 'YT_CHANNEL', headers: YT_HEADERS, userData });
    } else if (s.type === 'youtube-video') {
        const id = u.hostname === 'youtu.be' ? u.pathname.slice(1) : (u.searchParams.get('v') ?? u.pathname.split('/')[2]);
        startRequests.push({ url: `https://www.youtube.com/watch?v=${id}`, label: 'YT_VIDEO', headers: YT_HEADERS, userData });
    } else if (s.type === 'link-in-bio') {
        startRequests.push({ url: s.input, label: 'BIO', userData });
    } else {
        pagesQueued.set(s.key, 1);
        startRequests.push({ url: s.input, label: 'WEB', userData });
    }
}

log.info(`Analyzing ${sources.size} competitor(s): ${[...sources.values()].map((s) => `${s.name} (${s.type})`).join(', ')}`);
await crawler.run(startRequests);

// ---------- Rankings and report ----------

const perSource = [...sources.values()].map((source) => {
    const programs = collector.programsFor(source.name);
    return { source, programs, linksFound: collector.findings.filter((f) => f.source === source.name).length };
});
const networks = collector.networkTotals();
const generatedAt = new Date().toISOString();

const store = await Actor.openKeyValueStore();
await store.setValue(
    'PROGRAMS',
    perSource.map((s) => ({ source: s.source.name, type: s.source.type, analyzed: s.source.analyzed, programs: s.programs })),
);
await store.setValue(
    'REPORT',
    renderReport({ generatedAt, sources: perSource, networks, showPoweredBy: input.showPoweredBy ?? true }),
    { contentType: 'text/html; charset=utf-8' },
);
const summary = {
    generatedAt,
    competitors: perSource.map((s) => ({
        source: s.source.name,
        type: s.source.type,
        analyzed: s.source.analyzed,
        affiliateLinks: s.linksFound,
        programs: s.programs.length,
        top5: s.programs.slice(0, 5).map((p) => `${p.merchant} (${p.network}, ${p.mentions})`),
        couldNotRead: s.source.failed.length,
    })),
    networks,
    linksFollowed: resolver?.resolvedCount ?? 0,
    reportUrl: store.getPublicUrl('REPORT'),
};
await store.setValue('SUMMARY', summary);

const totalAnalyzed = perSource.reduce((n, s) => n + s.source.analyzed, 0);
const status = `Found ${collector.findings.length} affiliate link(s) and ${perSource.reduce((n, s) => n + s.programs.length, 0)} program(s) across ${totalAnalyzed} page(s)/video(s).`;
log.info(status);
log.info(`HTML report: ${summary.reportUrl}`);
if (totalAnalyzed === 0) await Actor.fail(`Nothing could be analyzed. Check the URLs. ${status}`);
else await Actor.exit(status);
