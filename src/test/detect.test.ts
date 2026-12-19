import { test } from 'node:test';
import assert from 'node:assert/strict';
import { classifySource, detectAffiliate, extractUrlsFromText, parseUrl, registrableDomain, unwrapRedirector } from '../detect.js';
import { findHtmlRedirect } from '../resolve.js';
import { channelIdFromHtml, parseRss, videoFromHtml } from '../youtube.js';

const d = (s: string) => detectAffiliate(parseUrl(s)!);

test('recognizes major networks', () => {
    assert.deepEqual(d('https://www.amazon.com/dp/B0ABC?tag=techcr-20'), { network: 'Amazon Associates', affiliateId: 'techcr-20', merchantHint: 'Amazon' });
    assert.equal(d('https://www.amazon.co.uk/dp/B0ABC'), null);
    assert.equal(d('https://amzn.to/3xyz')?.network, 'Amazon Associates');
    const impact = d('https://nordvpn.sjv.io/c/1234567/890/1234');
    assert.equal(impact?.network, 'Impact');
    assert.equal(impact?.affiliateId, '1234567');
    assert.equal(impact?.merchantHint, 'Nordvpn');
    assert.equal(d('https://go.brand.com/c/111/222/333')?.network, 'Impact');
    assert.equal(d('https://www.shareasale.com/r.cfm?b=1&u=98765&m=4321')?.affiliateId, '98765');
    assert.equal(d('https://www.anrdoezrs.net/click-123-456')?.network, 'CJ Affiliate');
    assert.equal(d('https://www.awin1.com/cread.php?awinmid=1&awinaffid=555')?.affiliateId, '555');
    assert.equal(d('https://click.linksynergy.com/deeplink?id=abc&mid=1')?.network, 'Rakuten Advertising');
    assert.equal(d('https://myid.vendor.hop.clickbank.net')?.affiliateId, 'myid');
    assert.equal(d('https://apify.com/store?fpr=i6ouv')?.network, 'FirstPromoter');
    assert.equal(d('https://notion.so/?ps_partner_key=abc123')?.network, 'PartnerStack');
    assert.equal(d('https://saas.io/?via=jane')?.network, 'Rewardful');
    assert.equal(d('https://hosting.com/?ref=jane42')?.network, 'In-house program');
});

test('ignores ordinary links and source-tracking ref values', () => {
    assert.equal(d('https://example.com/about'), null);
    assert.equal(d('https://tool.com/?ref=producthunt'), null);
    assert.equal(d('https://tool.com/?utm_source=newsletter'), null);
});

test('classifies sources', () => {
    assert.equal(classifySource(parseUrl('https://www.youtube.com/@mkbhd')!), 'youtube-channel');
    assert.equal(classifySource(parseUrl('https://youtu.be/abcdefghijk')!), 'youtube-video');
    assert.equal(classifySource(parseUrl('https://www.youtube.com/watch?v=abcdefghijk')!), 'youtube-video');
    assert.equal(classifySource(parseUrl('https://linktr.ee/creator')!), 'link-in-bio');
    assert.equal(classifySource(parseUrl('https://bestvpn.blog/reviews')!), 'website');
});

test('helpers', () => {
    assert.equal(registrableDomain('shop.brand.co.uk'), 'brand.co.uk');
    assert.equal(registrableDomain('www.nordvpn.com'), 'nordvpn.com');
    assert.equal(unwrapRedirector(parseUrl('https://www.youtube.com/redirect?event=x&q=https%3A%2F%2Famzn.to%2Fabc')!).toString(), 'https://amzn.to/abc');
    assert.deepEqual(extractUrlsFromText('Get it here: https://amzn.to/abc. Also https://geni.us/xyz!'), ['https://amzn.to/abc', 'https://geni.us/xyz']);
    assert.deepEqual(extractUrlsFromText('{"url":"https:\\/\\/brand.com\\/?ref=me"}'), ['https://brand.com/?ref=me']);
    assert.equal(findHtmlRedirect('<meta http-equiv="refresh" content="0;url=https://brand.com/?aff=1">'), 'https://brand.com/?aff=1');
    assert.equal(findHtmlRedirect('<script>window.location.href = "https://brand.com/x";</script>'), 'https://brand.com/x');
});

test('youtube parsing', () => {
    assert.equal(channelIdFromHtml('..."externalId":"UCBJycsmduvYEL83R_U4JriQ"...'), 'UCBJycsmduvYEL83R_U4JriQ');
    const rss = `<?xml version="1.0"?><feed xmlns:yt="http://www.youtube.com/xml/schemas/2015" xmlns:media="http://search.yahoo.com/mrss/" xmlns="http://www.w3.org/2005/Atom">
<title>Tech Creator</title>
<entry><yt:videoId>abcdefghijk</yt:videoId><title>Best VPN 2026</title><published>2026-12-01T10:00:00+00:00</published>
<media:group><media:description>Try NordVPN: https://nordvpn.sjv.io/c/1/2/3 &amp; my gear https://amzn.to/xyz</media:description></media:group></entry>
</feed>`;
    const { channelName, videos } = parseRss(rss);
    assert.equal(channelName, 'Tech Creator');
    assert.equal(videos.length, 1);
    assert.equal(videos[0].title, 'Best VPN 2026');
    assert.deepEqual(extractUrlsFromText(videos[0].description), ['https://nordvpn.sjv.io/c/1/2/3', 'https://amzn.to/xyz']);
    const page = `var ytInitialPlayerResponse = {"videoDetails":{"videoId":"abcdefghijk","title":"My \\"desk\\" setup","shortDescription":"Desk: https://amzn.to/desk\\nChair: https://geni.us/chair"}};`;
    const v = videoFromHtml(page, 'https://www.youtube.com/watch?v=abcdefghijk');
    assert.equal(v?.title, 'My "desk" setup');
    assert.deepEqual(extractUrlsFromText(v!.description), ['https://amzn.to/desk', 'https://geni.us/chair']);
});
