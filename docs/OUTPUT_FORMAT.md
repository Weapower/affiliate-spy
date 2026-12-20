# Affiliate Spy: exact input and output format

Actor: `b.bouhacina/affiliate-spy` (Actor ID `9WEt9fKIr8Us7Fm9M`), version 1.0.
Field names below are exact and stable; new fields may be added in future versions, existing ones will not be renamed.
Example values come from a real run on scrapescraping.com and the Weaver Power Lifestyle Boost YouTube channel (19 Dec 2026); where a value wasn't visible in the report, it is marked "illustrative".

---

## 1. Input

```json
{
  "startUrls": [
    { "url": "https://scrapescraping.com/" },
    { "url": "https://www.youtube.com/@weaverpower1272" },
    { "url": "https://linktr.ee/someone" }
  ],
  "maxPagesPerSite": 20,
  "maxVideosPerChannel": 15,
  "followRedirects": true,
  "maxConcurrency": 10,
  "showPoweredBy": true
}
```

| Field | Type | Default | Limits | Meaning |
|---|---|---|---|---|
| `startUrls` | array of `{ "url": string }` | (required) | | Competitors. Any mix of websites/blogs, YouTube channels (`/@name`, `/channel/UC…`, `/c/…`, `/user/…`), YouTube videos (`/watch?v=`, `youtu.be/`, `/shorts/`), link-in-bio pages (Linktree, Beacons, Stan Store, bio.link, lnk.bio, Koji, Carrd and others). A URL without `https://` is accepted. |
| `maxPagesPerSite` | integer | 20 | 1–2000 | Pages crawled per website (same domain). |
| `maxVideosPerChannel` | integer | 15 | 1–15 | Latest videos read per YouTube channel (YouTube's public feed has max 15). |
| `followRedirects` | boolean | true | | Unmask shortened/cloaked links (amzn.to, bit.ly, geni.us, /go/…). |
| `maxConcurrency` | integer | 10 | 1–50 | Parallel requests. |
| `proxyConfiguration` | object | none | | Standard Apify proxy object, e.g. `{ "useApifyProxy": true }`. |
| `showPoweredBy` | boolean | true | | Footer with a link in the HTML report. |

Each `startUrls` entry becomes one **competitor** (websites are grouped by domain).

---

## 2. Dataset: one item per affiliate link found

Only affiliate links are saved (ordinary links are skipped). One item per unique link per page or video.

| Field | Type | Always present | Meaning |
|---|---|---|---|
| `source` | string | yes | Competitor name: the domain for websites (`scrapescraping.com`), the channel name for YouTube channels, the video title for single videos, `host/path` for link-in-bio pages. |
| `sourceType` | string | yes | One of: `website`, `youtube-channel`, `youtube-video`, `link-in-bio`. |
| `foundOn` | string (URL) | yes | Page URL, or video URL `https://www.youtube.com/watch?v=…`. |
| `foundOnTitle` | string | yes (may be `""`) | Page `<title>` or video title. |
| `link` | string (URL) | yes | The link as published (after unwrapping youtube.com/redirect, google.com/url, l.facebook.com wrappers). |
| `finalUrl` | string (URL) | yes | Where the link ends after redirects. Same as `link` when not followed. |
| `redirectHops` | integer | yes | Number of redirects followed (0 = not followed or no redirect). |
| `network` | string | yes | See the value list below. |
| `merchant` | string | yes | Brand name, e.g. `Apify`, `Amazon`, `Nordvpn`. `"Unknown merchant"` when the network hid the destination. Derived from the domain, so casing is "Capitalized" (`Clickfunnels`, `Phantombuster`). |
| `affiliateId` | string or `null` | yes | Competitor's affiliate ID / tag when visible (`i6ouv`, `techcr-20`), else `null`. |
| `note` | string or `null` | yes | Explanation when something couldn't be seen, else `null`. |

**Possible `network` values** (exact strings):
`Amazon Associates`, `Impact`, `ShareASale`, `CJ Affiliate`, `Awin`, `Rakuten Advertising`, `ClickBank`, `Digistore24`, `WarriorPlus`, `JVZoo`, `eBay Partner Network`, `Walmart (Impact)`, `Target (Impact)`, `Skimlinks`, `Sovrn Commerce`, `Geniuslink`, `LTK (rewardStyle)`, `Gumroad`, `Booking.com Affiliate`, `FirstPromoter`, `PartnerStack`, `Refersion`, `Rewardful`, `HasOffers / TUNE`, `In-house program`, `Cloaked link (network hidden)`.

**Example items**

```json
[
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
  },
  {
    "source": "Weaver Power Lifestyle Boost",
    "sourceType": "youtube-channel",
    "foundOn": "https://www.youtube.com/watch?v=EmV4mLNWoME",
    "foundOnTitle": "What Is Clickfunnels? Step-By-Step Clickfunnels Review Tutorial",
    "link": "http://bit.ly/ClickFunnels14Daytrial",
    "finalUrl": "https://www.clickfunnels.com/signup-flow?aff=1166461",
    "redirectHops": 2,
    "network": "In-house program",
    "merchant": "Clickfunnels",
    "affiliateId": "1166461",
    "note": null
  }
]
```
(`finalUrl` and `redirectHops` in these two examples are illustrative; all other values are from the real run.)

---

## 3. Key-value store records

### `PROGRAMS`: ranking per competitor (best for progress bars and brand rankings)

An array with one object per competitor, in input order. `programs` is already sorted: most `mentions` first, then most `links`, then brand name A→Z.

```json
[
  {
    "source": "scrapescraping.com",
    "type": "website",
    "analyzed": 8,
    "programs": [
      {
        "merchant": "Apify",
        "network": "FirstPromoter",
        "mentions": 3,
        "links": 11,
        "affiliateIds": ["i6ouv"],
        "pages": [
          { "url": "https://scrapescraping.com/", "title": "Reliable Web Data, Scraping Tools & Guides" },
          { "url": "https://scrapescraping.com/contact/", "title": "Contact | Scrape Scraping" },
          { "url": "https://scrapescraping.com/services/", "title": "Services & Free Tools | Scrape Scraping" }
        ],
        "exampleLink": "https://www.apify.com/?fpr=i6ouv"
      },
      {
        "merchant": "Octoparse",
        "network": "FirstPromoter",
        "mentions": 2,
        "links": 2,
        "affiliateIds": ["power15"],
        "pages": [
          { "url": "https://scrapescraping.com/", "title": "Reliable Web Data, Scraping Tools & Guides" },
          { "url": "https://scrapescraping.com/services/", "title": "Services & Free Tools | Scrape Scraping" }
        ],
        "exampleLink": "https://octoparse.com/?fpr=power15"
      }
    ]
  },
  {
    "source": "Weaver Power Lifestyle Boost",
    "type": "youtube-channel",
    "analyzed": 15,
    "programs": [
      {
        "merchant": "Clickfunnels",
        "network": "In-house program",
        "mentions": 1,
        "links": 1,
        "affiliateIds": ["1166461"],
        "pages": [{ "url": "https://www.youtube.com/watch?v=EmV4mLNWoME", "title": "What Is Clickfunnels? Step-By-Step Clickfunnels Review Tutorial" }],
        "exampleLink": "http://bit.ly/ClickFunnels14Daytrial"
      }
    ]
  }
]
```
(`links` for Apify is illustrative; the other numbers are from the real run.)

| Field | Meaning |
|---|---|
| `source`, `type` | Same as `source` / `sourceType` in the dataset. |
| `analyzed` | Pages or videos actually read for this competitor (use it as the denominator for "share of pages"). |
| `programs[].merchant` / `.network` | One program = one brand + network pair. |
| `programs[].mentions` | Number of distinct pages/videos where the program appears. **Use this for rankings and progress bars** (bar width = mentions ÷ the top program's mentions, or ÷ `analyzed`). |
| `programs[].links` | Total affiliate links for this program (can be higher than mentions). |
| `programs[].affiliateIds` | Up to 5 distinct IDs; empty array if none visible. |
| `programs[].pages` | Up to 10 `{ url, title }` where it appears. |
| `programs[].exampleLink` | One published link for this program. |

A competitor with no affiliate links has `"programs": []`.

### `SUMMARY`: totals for the whole run

```json
{
  "generatedAt": "2026-12-19T19:20:57.000Z",
  "competitors": [
    {
      "source": "scrapescraping.com",
      "type": "website",
      "analyzed": 8,
      "affiliateLinks": 13,
      "programs": 3,
      "top5": ["Apify (FirstPromoter, 3)", "Octoparse (FirstPromoter, 2)", "Phantombuster (Rewardful, 2)"],
      "couldNotRead": 0
    },
    {
      "source": "Weaver Power Lifestyle Boost",
      "type": "youtube-channel",
      "analyzed": 15,
      "affiliateLinks": 2,
      "programs": 2,
      "top5": ["Clickfunnels (In-house program, 1)", "Diggyminer (JVZoo, 1)"],
      "couldNotRead": 0
    }
  ],
  "networks": [
    { "network": "FirstPromoter", "links": 11, "merchants": 2 },
    { "network": "Rewardful", "links": 2, "merchants": 1 },
    { "network": "JVZoo", "links": 1, "merchants": 1 },
    { "network": "In-house program", "links": 1, "merchants": 1 }
  ],
  "linksFollowed": 0,
  "reportUrl": "https://api.apify.com/v2/key-value-stores/<storeId>/records/REPORT"
}
```
(`linksFollowed` and the exact `generatedAt` milliseconds are illustrative.)

- `top5` entries are strings in the format `"<merchant> (<network>, <mentions>)"`. For structured data, use `PROGRAMS` instead.
- `networks` is sorted by `links`, highest first; `merchants` = number of distinct brands on that network.

### `REPORT`
The finished HTML report (content type `text/html`).

---

## 4. Getting the data through the API

Replace `<TOKEN>` with an Apify API token.

- Run and get the dataset items in one call (good for runs under ~5 minutes):
  `POST https://api.apify.com/v2/acts/b.bouhacina~affiliate-spy/run-sync-get-dataset-items?token=<TOKEN>` with the input JSON as the body.
- After any run, using its run ID:
  - Dataset items: `GET https://api.apify.com/v2/actor-runs/<runId>/dataset/items?token=<TOKEN>`
  - Rankings: `GET https://api.apify.com/v2/actor-runs/<runId>/key-value-store/records/PROGRAMS?token=<TOKEN>`
  - Totals: `GET https://api.apify.com/v2/actor-runs/<runId>/key-value-store/records/SUMMARY?token=<TOKEN>`
  - Report: `GET https://api.apify.com/v2/actor-runs/<runId>/key-value-store/records/REPORT?token=<TOKEN>`

## 5. Pricing
Pay per event: `page-analyzed`, charged once per web page, link-in-bio page or YouTube video read. $6 / $5 / $4 / $3 per 1,000 on the Free / Starter / Scale / Business Apify plans, plus a tiny Actor start fee.
