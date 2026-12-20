# Affiliate Spy: Competitor Affiliate Programs Finder

**Paste a competitor's website, YouTube channel or link-in-bio page. See every affiliate program they earn from, ranked.**

[![Run on Apify](https://img.shields.io/badge/Run%20on-Apify-97d700?style=for-the-badge)](https://apify.com/b.bouhacina/affiliate-spy?fpr=i6ouv)

Every affiliate marketer asks the same question: *what is working for my competitors?* The answer is in their links, but those links are hidden behind `amzn.to`, `bit.ly`, `geni.us` and `/go/brand` redirects, spread over hundreds of articles and video descriptions.

Affiliate Spy reads them all, unmasks every hidden link, and gives you a simple ranking:

> **Top programs for @techcreator:** NordVPN (Impact), 14 videos · Amazon (tag `techcr-20`), 11 videos · Notion (PartnerStack), 6 videos…

![Example report: affiliate programs found on a website and a YouTube channel](https://raw.githubusercontent.com/Weapower/affiliate-spy/main/docs/report-example.png)

## What you can analyze

| Paste… | What it reads |
|---|---|
| **A website or blog** | Crawls its articles (you choose how many) and checks every outgoing link |
| **A YouTube channel** (`youtube.com/@name`) | Reads the descriptions of the latest videos (up to 15) |
| **A YouTube video** | Reads its description |
| **A link-in-bio page** (Linktree, Beacons, Stan Store, bio.link, lnk.bio, Koji, Carrd and more) | Reads every link on the page. This is where TikTok and Instagram creators put their affiliate links. |

Mix them in one run: compare a blog, a YouTube channel and an Instagram creator's Linktree side by side.

## What it recognizes

- **Amazon Associates** (with the competitor's `tag`), including `amzn.to` short links
- **Impact** (including brands' custom tracking domains), **ShareASale**, **CJ Affiliate**, **Awin**, **Rakuten**, **ClickBank**, **Digistore24**, **JVZoo**, **WarriorPlus**, **eBay Partner Network**, **Skimlinks**, **Sovrn**, **LTK**, **Geniuslink**, **Gumroad**, **Booking.com**
- **SaaS programs:** **PartnerStack**, **FirstPromoter**, **Rewardful**, **Refersion**, **TUNE/HasOffers**
- **In-house programs** using `ref=`, `aff=`, `affiliate=` and similar (source tags like `?ref=producthunt` are ignored)
- **Cloaked links** like `/go/brand`, `/recommends/brand` and `/out/brand`, followed to the real brand

## Output

- **HTML report**: one section per competitor with brands ranked by how many pages or videos promote them, the network, the competitor's affiliate ID and where each link appears.
- **Dataset**: every affiliate link found, with competitor, page or video, brand, network, affiliate ID, original link and final destination. Download it as Excel, CSV or JSON.
- **PROGRAMS** and **SUMMARY** records for automations (Google Sheets, Make, Zapier, n8n, AI agents).

## Output format (for developers and AI agents)

Every dataset item is one affiliate link:

```json
{
  "source": "scrapescraping.com",
  "sourceType": "website",
  "foundOn": "https://scrapescraping.com/",
  "foundOnTitle": "Reliable Web Data, Scraping Tools & Guides",
  "link": "https://www.apify.com/?fpr=i6ouv",
  "finalUrl": "https://apify.com/?fpr=i6ouv",
  "redirectHops": 1,
  "network": "FirstPromoter",
  "merchant": "Apify",
  "affiliateId": "i6ouv",
  "note": null
}
```

- `sourceType` is `website`, `youtube-channel`, `youtube-video` or `link-in-bio`.
- `affiliateId` and `note` can be `null`. `merchant` is `"Unknown merchant"` when a network hides the destination.
- The **`PROGRAMS`** record in the key-value store holds a ready-made ranking per competitor: `[{ source, type, analyzed, programs: [{ merchant, network, mentions, links, affiliateIds, pages, exampleLink }] }]`, sorted by `mentions` (pages or videos where the brand appears). Use it for leaderboards and progress bars.
- The **`SUMMARY`** record has totals and the top 5 programs per competitor; **`REPORT`** is the HTML report.

Full reference with every field, all `network` values and API examples: [docs/OUTPUT_FORMAT.md](https://github.com/Weapower/affiliate-spy/blob/main/docs/OUTPUT_FORMAT.md)

## How to use it

1. Open [Affiliate Spy on Apify](https://apify.com/b.bouhacina/affiliate-spy?fpr=i6ouv) and click **Try for free**.
2. Paste one or more competitors.
3. Click **Start**. A 20-page blog or a YouTube channel takes about a minute.
4. Open the **report** in the Output tab.

## Ideas for using the results

- **Find programs to join**: if three competitors promote the same brand, it probably converts.
- **Spot the network**: join the same network to get the same offer, or look for a better commission elsewhere.
- **Track changes**: schedule a monthly run to see which new brands competitors start promoting.

## Limits

- YouTube's public feed shows the latest 15 videos of a channel.
- Some networks block automated visits, so the final brand can't always be seen. Those links appear as "Unknown merchant", with the network still identified.
- TikTok, Instagram, X and Facebook profiles aren't read directly because they require logins. Analyze the creator's link-in-bio page instead.
- Commission rates aren't shown on competitor pages, so they aren't in the results.

## Run it locally

```bash
git clone https://github.com/Weapower/affiliate-spy
cd affiliate-spy
npm install
mkdir -p storage/key_value_stores/default
echo '{"startUrls":[{"url":"https://example-blog.com"}],"maxPagesPerSite":10}' > storage/key_value_stores/default/INPUT.json
npm start
```

`npm test` runs the unit tests. Built with [Crawlee](https://crawlee.dev) and [Cheerio](https://cheerio.js.org). By the maker of [Accessibility Regression Monitor](https://apify.com/b.bouhacina/accessibility-regression-monitor?fpr=i6ouv).

## License

MIT. Links to Apify in this README are affiliate links; using them supports this project at no extra cost to you.
