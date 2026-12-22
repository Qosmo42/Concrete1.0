# Slice 0: Endpoint-to-Store Map

**Legend**
- **JSON** = a file in `data/`. **D1** = the D1 database. **DO** = the Durable Object worker (`question-room-worker`). **B2** = B2 object storage. **External** = a third-party service.
- Rows built from your known facts say so. Anything else is **verify in code**. A name match to a data file is stated as "name match" and still needs checking.

| Endpoint | Store | What it stores | Notes |
|---|---|---|---|
| apart | JSON: `data/apart.json` | Time-apart and countdown records | Name match. |
| auth | verify in code | Login credentials or session data (assumed) | Could use `profiles.json`, D1 or env secrets. Check where sessions live and how they are verified. |
| bucket-list | verify in code | Shared bucket list items (assumed) | No `bucket-list` data file is in the inventory, so it is not a plain name match. Likely D1, but verify in code. |
| calendar | JSON: `data/calendar-events.json` | Calendar events, including recurring and special dates | Name differs from the endpoint. Confirm no second store. |
| calendar-feed.ics | JSON: `data/calendar-events.json` (read only, assumed) | Nothing of its own; builds an iCalendar feed from events | Output must stay stable because phones subscribe to it. Check whether it reads anything beyond events. Verify in code. |
| calendar-sync | External calendar service (verify in code) plus `data/calendar-events.json` | Sync state or tokens (verify in code) | Check which provider, and where its tokens or sync markers are kept. |
| custom-moods | JSON: `data/custom-moods.json` | Custom mood definitions | Name match. Mood history may be stored elsewhere. Verify in code. |
| daily-questions | JSON: `data/daily-questions.json` | One question and both answers per day | Name match. Question picked client-side by Perth date. |
| gallery | External (Google Photos) and B2; metadata store verify in code | Photo and video records and references; the files live in B2 or Google Photos | Known: involves Google Photos and B2. Check where the photo list or index is kept. |
| gallery-auth | D1 (assumed, verify in code) | Gallery access check or the encrypted Google credentials | The Google refresh token is encrypted in D1. Verify whether this endpoint reads or writes it, or only gates access. |
| google-auth | External (Google OAuth) plus D1 | The Google refresh token, encrypted, in D1 | Known: token is encrypted in D1. Do not change the encryption method or key handling. Verify in code. |
| heart | JSON: `data/heart.json` | Heart counter or state | Name match. |
| journal | JSON: `data/journal.json` | Shared journal entries | Name match. |
| kiss-permission | verify in code | Kiss permission requests and answers (assumed) | No matching data file. Could be inside `heart.json`, in D1 or in the DO. |
| notes | JSON: `data/notes.json` | Notes and messages between the couple | Name match. Check whether the `messages` page uses it. |
| open-when | JSON: `data/open-when.json` | "Open when" letters and opened state | Name match. |
| plant | JSON: `data/plant.json` | Plant growth and care state | Name match. |
| profile | JSON: `data/profiles.json` | Each partner's profile | Name differs (singular endpoint, plural file). |
| question-room | DO: `question-room-worker` | Live game and shared state (questions, answers, rooms) | Known. Do not change storage keys or state shape. Check whether four-in-a-row and presence also use this worker. |
| rules | JSON: `data/rules.json` | Couple's rules list | Name match. |
| shared-accounts | verify in code | Shared account details (assumed) | No matching data file. Could be in `profiles.json`, D1 or env secrets. Treat as sensitive. |
| sticker-photo | DO storage | Stickers placed on photos | Known: saved into Durable Object storage. Verify in code whether it is the `question-room-worker` or another DO class. |
| tiktok | JSON: `data/tiktok-plans.json` | TikTok plans list | Name differs. |
| timeline | JSON: `data/timeline.json` | Timeline events | Name match. |
| trackers | verify in code | Tracker entries, likely for the bathroom page (assumed) | No matching data file. Likely D1; verify in code. |
| upload | B2 | Uploaded photo and video files | Known: goes to B2. Check where the record of each upload is kept (possibly `gallery`'s store) and the size and type limits. |
| vault | DO: `question-room-worker` | Encrypted vault blob (AES-GCM, client-side only) | Known (Slice 9, 2026-12-13): `functions/api/vault.js` reads/writes the blob via `roomRequest`; the server only ever sees an opaque ciphertext. No matching data file. Treat as sensitive. |
| watch-together | JSON: `data/watch-queue.json` | Watch queue | Name differs. Check whether live playback sync runs through this endpoint, polling, or the DO. Verify in code. |
| whiteboard | D1 | Whiteboard strokes and shapes | Known. Note the table names and schema in the dump. |
| wishlist | JSON: `data/wishlist.json` | Wishlist items | Name match. |
| would-you-rather | JSON: `data/would-you-rather.json` | Questions and answers | Name match. |
| youtube-config | DO: `question-room-worker` | YouTube OAuth web client ID | Known (Slice 9, 2026-12-13): `functions/api/youtube-config.js` gets/sets the client ID via `roomRequest`; stored in DO state. |
| youtube-videos | DO: `question-room-worker` + External (YouTube Data API) | Shared video list (videoId, title, description, album) | Known (Slice 9, 2026-12-13): GET reads the list from the DO; POST verifies the upload against YouTube (must be unlisted) with the uploader's own OAuth token, then saves via `roomRequest`. No API key stored. |

---

## Coverage check

**Data files and the endpoint that owns each**

| Data file | Endpoint |
|---|---|
| apart | apart |
| calendar-events | calendar (and read by calendar-feed.ics) |
| custom-moods | custom-moods |
| heart | heart |
| journal | journal |
| notes | notes |
| open-when | open-when |
| plant | plant |
| profiles | profile |
| rules | rules |
| tiktok-plans | tiktok |
| timeline | timeline |
| watch-queue | watch-together |
| wishlist | wishlist |
| would-you-rather | would-you-rather |

All 15 data files map to an endpoint.

**Endpoints with no data file (stores to confirm):** auth, bucket-list, calendar-sync, gallery, gallery-auth, google-auth, kiss-permission, question-room, shared-accounts, sticker-photo, trackers, upload, whiteboard. (Settled in Slice 9, 2026-12-13: vault, youtube-config and youtube-videos all store in the question-room Durable Object — see their rows above.)

## What to settle in the code first

1. **How JSON files are written in production.** Pages Functions cannot write to a deployed `data/` folder at runtime. Find out how writes persist (for example a repository commit, a storage binding, or another store) and how reads see the update. Everything in the JSON rows depends on this.
2. **Stores for bucket-list, trackers, kiss-permission, shared-accounts and auth.** None has a matching data file. (Vault settled in Slice 9, 2026-12-13: question-room Durable Object, encrypted blob.)
3. **The D1 schema.** List every table, which endpoint owns it, and which hold encrypted data (the Google token). Dump it before the rebuild.
4. **Which DO classes exist.** Confirm whether `sticker-photo` and any presence or game state use the same worker as `question-room`.
5. **Where gallery and upload records live**, and how B2 object keys map to them.
6. **Secrets and bindings.** List every env variable and binding each endpoint needs (Google, B2, YouTube, encryption key) so the staging project can be configured.

---

## Addendum (foundation, 2026-12-09): how JSON writes persist — settled

**Question 1 above is answered.** Pages Functions never write to the deployed
`data/` folder. JSON-backed endpoints read *and* write through the GitHub API,
committing back to the repo:

- Read: `GET https://api.github.com/repos/{env.GITHUB_REPO}/contents/data/<name>.json?ref={env.GITHUB_BRANCH || 'main'}` with `Authorization: Bearer env.GITHUB_TOKEN`, base64-decode the content.
- Write: `PUT` to the same contents URL with `{ message, content (base64), branch, sha }` — the file SHA from the read, so a stale write is rejected by GitHub.
- Evidence: `functions/api/journal.js` (`getStore` / `saveStore`) and `functions/api/rules.js` (`getRules` / `saveRules`) both do exactly this.
- Reads see the update because reads fetch from GitHub at the branch ref, not from the deployed folder. A committed write is visible on the next read, and (on main) Pages redeploys from the new commit.

Consequence for the rebuild: JSON-backed slices keep this exact pattern — same env vars (`GITHUB_REPO`, `GITHUB_TOKEN`, `GITHUB_BRANCH`), same contents-API calls, same SHA discipline. No new write path, no storage binding.
