/**
 * Reading YouTube without an API key: the channel page gives the channel ID,
 * the public RSS feed gives the latest videos with their full descriptions,
 * and a video page holds its description in the embedded player data.
 */
import * as cheerio from 'cheerio';

export interface Video {
    videoId: string;
    title: string;
    url: string;
    description: string;
    published: string | null;
}

export const YT_HEADERS = {
    'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0 Safari/537.36',
    'Accept-Language': 'en-US,en;q=0.9',
    // Skips the EU cookie-consent interstitial.
    Cookie: 'CONSENT=YES+cb; SOCS=CAI',
};

export function channelIdFromUrl(url: URL): string | null {
    const m = /^\/channel\/(UC[\w-]{22})/.exec(url.pathname);
    return m ? m[1] : null;
}

export function channelIdFromHtml(html: string): string | null {
    const patterns = [
        /"externalId":"(UC[\w-]{22})"/,
        /<link rel="canonical" href="https?:\/\/www\.youtube\.com\/channel\/(UC[\w-]{22})"/,
        /<meta itemprop="(?:identifier|channelId)" content="(UC[\w-]{22})"/,
        /"browseId":"(UC[\w-]{22})"/,
        /"channelId":"(UC[\w-]{22})"/,
    ];
    for (const p of patterns) {
        const m = p.exec(html);
        if (m) return m[1];
    }
    return null;
}

export function channelNameFromHtml(html: string): string | null {
    const m = /<meta property="og:title" content="([^"]+)"/.exec(html);
    return m ? cheerio.load(`<p>${m[1]}</p>`)('p').text() : null;
}

export function rssUrl(channelId: string): string {
    return `https://www.youtube.com/feeds/videos.xml?channel_id=${channelId}`;
}

export function parseRss(xml: string): { channelName: string | null; videos: Video[] } {
    const $ = cheerio.load(xml, { xmlMode: true });
    const channelName = $('feed > title').first().text() || null;
    const videos: Video[] = [];
    $('entry').each((_, el) => {
        const e = $(el);
        const videoId = e.find('yt\\:videoId').text();
        if (!videoId) return;
        videos.push({
            videoId,
            title: e.find('title').first().text(),
            url: `https://www.youtube.com/watch?v=${videoId}`,
            description: e.find('media\\:description').text(),
            published: e.find('published').text() || null,
        });
    });
    return { channelName, videos };
}

/** Reads one JSON string value after `"key":` and decodes it. */
function jsonStringAfter(html: string, key: string): string | null {
    const m = new RegExp(`"${key}":("(?:[^"\\\\]|\\\\.)*")`).exec(html);
    if (!m) return null;
    try {
        return JSON.parse(m[1]) as string;
    } catch {
        return null;
    }
}

export function videoFromHtml(html: string, url: string): Video | null {
    const details = /"videoDetails":\{"videoId":"([\w-]{11})"/.exec(html);
    const description = jsonStringAfter(html, 'shortDescription');
    if (!details || description === null) return null;
    const after = html.slice(details.index);
    return {
        videoId: details[1],
        title: jsonStringAfter(after, 'title') ?? '',
        url,
        description,
        published: jsonStringAfter(html, 'publishDate'),
    };
}
