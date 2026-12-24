# ทีวีไทย 90s–2000s · Thai TV 90s–2000s

A retro CRT television that channel-surfs Thai clips from 1990–2009: music videos, commercials,
soap openings, cartoons, movie trailers, news, game shows, sports and station idents. Channel 10 is American TV from the
same years: commercials, network promos and bumpers, show intros. It stays out of "Everything", which is Thai only.
Every clip plays from its original uploader on YouTube.

The site is plain HTML and JavaScript (`index.html`, `data.js`, `data90.js`) with no build step.

## How the clip list maintains itself

`.github/workflows/site.yml` runs on the 1st of every month and then publishes the site to GitHub Pages.

- **Every month:** every clip is checked with the YouTube Data API. Clips that were removed, made private,
  had embedding turned off, or are blocked in Thailand are dropped from the list.
- **January, April, July, October:** it also searches YouTube for new clips and adds up to 25 per channel.
  A clip is added only if its title names a year from 1990 to 2009 (C.E. or พ.ศ.), matches the channel,
  and passes the filters in `scripts/rules.mjs` (Thai only, no reactions, covers, reviews, Shorts and so on).
  Each run searches uploads since the previous search, plus a rotating slice of year-by-year searches.
- **Safety:** if more than 15% of clips look dead in one run, nothing is removed (that usually means
  YouTube or the network failed). Removed clips are never added back.
- Every run is listed in [`UPDATES.md`](UPDATES.md) with what was added and removed, so you can skim it
  and delete anything that does not fit. Hand edits to `data.js` and `data90.js` are kept.

Each visitor's browser also remembers, for 30 days, any clip YouTube refuses to play, and skips it.

## One-time setup

1. **Turn on Pages:** repository *Settings → Pages → Build and deployment → Source:* **GitHub Actions**.
2. **YouTube API key** (free):
   1. In the [Google Cloud console](https://console.cloud.google.com/), create a project.
   2. *APIs & Services → Library →* **YouTube Data API v3** → *Enable*.
   3. *APIs & Services → Credentials → Create credentials → API key.* Under *API restrictions*, restrict it to
      YouTube Data API v3.
   4. In this repository: *Settings → Secrets and variables → Actions → New repository secret*,
      name `YT_API_KEY`, value: the key.
3. **First run:** *Actions → Update clips and publish → Run workflow* (mode `full`).

Without the key the workflow still runs: it checks clips through YouTube's public embed endpoint and removes
dead ones, but it cannot search for new clips.

The free API quota is 10,000 units a day. A full run spends about 9,000 (90 searches at 100 units each,
plus about 1 unit per 50 clips checked). Monthly checks spend under 100.

## Run it yourself

```sh
node server.js                        # site on http://localhost:8123
node scripts/update.mjs --dry-run     # show what an update would change, write nothing
node scripts/update.mjs --check-only  # only remove dead clips
YT_API_KEY=... node scripts/update.mjs
```

Settings for `scripts/update.mjs` (environment variables): `QUOTA_BUDGET` (default 9000),
`MAX_NEW_PER_CHANNEL` (25), `MAX_REMOVE_SHARE` (0.15), `YEAR_QUERIES_PER_RUN` (60).

## Notes

- No logos or brand marks: the TV is an unbranded 90s set.
- Clip titles are the uploaders' own. The app links to each clip on YouTube.
