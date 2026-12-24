# MickeyRadio Android listener API

For the sideloaded `com.mickeyradio.android` client. Production base: `https://mickeyradio.com/api/public/listener/v1`. Publish MickeyRadio before using these new endpoints. The home-worker API and `rmw_` credentials are unchanged.

## Link in Chrome, not a WebView

1. The Android Link button opens `https://mickeyradio.com/link-device` in Chrome. The owner gate sends signed-out users to `/auth?redirect=%2Flink-device`; Google sign-in returns there. Only the confirmed Google owner passing `is_radio_owner` may issue codes.
2. Tap **Connect Android app**. The authenticated server creates 32 cryptographically random bytes encoded as 43 base64url characters, stores only SHA-256, and sets a ten-minute expiry.
3. Chrome navigates to `mickeyradio-app://link?code=<code>`. Register this scheme/host in the Android package. A visible **Open MickeyRadio app** fallback link allows a second direct user gesture if Chrome blocks asynchronous scheme navigation. Treat the code as a credential: never log it or include it in analytics.
4. Android exchanges it immediately with `POST /link`, `Content-Type: application/json`:

```json
{ "code": "<one-time code from Chrome>", "device_name": "Mickey's phone" }
```

Device name: 1–80 trimmed characters. Unknown fields rejected. Response 200: `{ "ok": true, "token": "rml_<64 hex>", "device_id": "<UUID>" }`. The credential is returned only once; store it securely with Android Keystore-backed storage. A lost exchange response requires a new Chrome link, never a reused code. Code burn and device creation happen in one transaction, so simultaneous exchanges produce one device. Invalid/expired/used code: 400 `{ "ok": false, "error": "Invalid, expired or used link code." }`.

Link attempts are limited to ten per ten-minute IP window in Cloud. The trusted Cloudflare client-IP header is hashed; arbitrary forwarded headers are ignored. Unknown/local clients share a fallback bucket. All attempts, including invalid bodies, count. 429 means wait ten minutes. IP hashes expire after a day and are cleaned on later attempts. This is an explicitly approved ad-hoc limit, not a platform-wide rate limiter.

Settings → **Linked devices** lists name, linked time, last used; **Unlink → Confirm unlink** sets revocation. The next credential authentication answers 401. Only the owner can list/unlink; browsers cannot read stored token hashes.

## Common authenticated contract

All following endpoints require `Authorization: Bearer rml_<64 lowercase hex>`; worker and MickeyNotes credentials are not accepted. Missing, invalid, revoked or no-longer-owner credential: 401 `{ "ok": false, "error": "Unauthorized" }`. Authentication updates last-used time and derives ownership solely from the linked device, never request input.

Responses carry `Cache-Control: private, no-store`. Do not log authorization, private descriptions/transcripts, capture codes, signed audio URLs or upstream bodies. Authentication/storage failures are safe generic 503/500 responses. Malformed fields/JSON: 400; unsupported content type: 415; oversize body: 413. JSON bodies are bounded to 40,000 bytes. These native endpoints do not need browser CORS.

### GET /whoami

200 `{ "ok": true, "device_id": "<UUID>", "device_name": "Mickey's phone", "playback_speed": 1.3 }`.

`playback_speed` is read from the linked device owner's existing `profiles.playback_speed`, shared with the web player. It is not a device-specific preference.

### GET /stations

Uses the same `rml_` authentication and `Cache-Control: private, no-store` as `/episodes`.

```json
{ "ok": true, "stations": [{
  "id": "morning", "name": "The Morning Brief",
  "tag": "A clearer start to your day",
  "description": "Your day, thoughtfully put together.",
  "artwork_url": "https://...",
  "episode_count": 2, "playable_count": 1,
  "latest_episode_at": "2026-12-07T00:00:00Z"
}] }
```

- Every shared `src/lib/radio.ts` registry station is returned in registry order, including empty stations (counts `0`, latest time `null`). Adding a registry station automatically exposes it here.
- Unknown owner episode `station_id` values follow the registry, one per ID, with title-cased names (hyphens/underscores become spaces) and null tag, description and artwork. They never borrow The Morning Brief's metadata.
- A final `podcasts` / `Podcasts` entry groups episodes with a non-null publisher, matching the separate podcast inbox; it remains visible when empty. Ordinary station totals and explicit station filters exclude these publisher episodes. Any original `station_id = podcasts` rows also belong to this group.
- Totals cover the linked device owner's non-sample collection, not just the current `/episodes` page. `latest_episode_at` is the maximum `created_at` in the group, not a feed publication date. `playable_count` counts stored usable HTTPS audio URLs or nonempty private audio paths under this owner; pending script-only episodes don't count. This is audio availability metadata, not a live test that a publisher is reachable or a storage file exists.
- All artwork is absolute HTTPS or null. No audio URLs, paths, scripts or other owners' station IDs are returned by this endpoint.

### GET /episodes?limit=60&offset=0&station_id=morning

Integer limit 1–100, default 60; optional integer offset 0–1000, default 0; invalid values answer 400. Optional `station_id` accepts any ID returned by `/stations`; unknown IDs return 400 `{ "ok": false, "error": "Unknown station_id." }`. URL-encode IDs. Filtering happens before offset/limit. Registry stations with zero episodes return an empty page. Use `station_id=podcasts` for publisher episodes (and original `podcasts` station rows).

Omitting `station_id` preserves the existing combined owner-private non-sample collection, including podcasts with their original station IDs. Ordering is unchanged: newest `created_at` first. No response fields are removed or renamed, and no script or storage path is returned. Pagination is offset-based, so new arrivals can shift pages; refresh from offset 0 when needed.

```json
{
  "ok": true,
  "playback_speed": 1.3,
  "current_episode_id": "<UUID or null>",
  "queue_ids": ["<UUID>"],
  "episodes": [{
    "id": "<UUID>", "title": "...", "description": "...",
    "station_id": "morning", "station_name": "The Morning Brief",
    "station_artwork_url": "https://...",
    "publisher": null, "artwork_url": null,
    "duration_seconds": 90, "created_at": "<ISO time>",
    "audio_status": "ready", "audio_url": "https://...",
    "position_seconds": 12.345, "completed": false, "saved": false
  }]
}
```

Status is `ready`, `waiting`, `making`, `failed` or `none`; `none` means no playable audio and no pending/failed job. Audio URL is existing HTTPS publisher audio, otherwise a six-hour signed private `radio-audio` URL for the owner's audio path, otherwise null. Refresh before using an expired signed URL. Artwork uses the shared web station registry, only absolute HTTPS URLs (unusable episode artwork becomes null). Unregistered episode station IDs use the same title-cased name/null artwork rule as `/stations`, rather than The Morning Brief. Podcast episode DTOs retain their original `station_id` and matching station metadata for backwards compatibility; their browse group is `podcasts`. Progress/completion/bookmarks are owner-scoped. Current/queue IDs are validated against owner non-sample episodes, so stale foreign references are never returned; IDs can refer to older episodes or different stations outside this filtered page.

### GET /queue

Same `rml_` bearer authentication, error format and `Cache-Control: private, no-store` header as `/episodes`. Returns the identical top-level shape (`ok`, `playback_speed`, `current_episode_id`, `queue_ids`, `episodes`) and exactly the same episode fields, progress, bookmarks and audio status.

Only the device owner's `listening_states.queue_ids` episodes are fetched, in queue order, followed by the current episode if it is not already queued. There is no pagination or station filter. Missing/deleted, foreign-owned and sample episodes are omitted from both the episode list and returned state IDs; an unavailable current episode becomes null. Empty/missing listening state returns an empty queue and episodes. This is read-only and never changes the saved queue.

Both `/queue` and `/episodes` sign required private storage audio links in one batched `createSignedUrls` call per request, with six-hour expiry. Only paths beginning with the authenticated user's `${user_id}/` prefix may be signed. Existing HTTPS publisher audio is returned unchanged; no signing call is made when none is needed. A failed/incomplete batch returns the same generic 503 audio error, never a partial success.

### GET /queue/state

Owner-authenticated alias of `/queue`; returns the same saved-state fallback and episode DTOs. Both this endpoint and the existing `/queue` and `/episodes` responses include:

- `last_source`: `"episodes"`, `"music"`, or `null` when no listening mode has been recorded.
- `last_source_at`: ISO-8601 timestamp of that source selection, or `null` when never recorded. It is independent of `playback_updated_at`, which also changes for queue edits.

`POST /music/radio`, `/music/play`, `/music/next`, and `/music/previous` accept the same JSON options as `POST /music/playback` with the command supplied by the path. The existing `/music/playback` command form remains supported.

Confirmed music `radio`, `play`, `next` and `previous` commands (and transfers with `play: true`) select music. Episode progress selects episodes after a successful owner/device handoff save. Web sends whether an episode is actually playing, so paused saves and queue-only edits do not switch the mode. Android may send optional `playing: false` to `/progress` for paused/seek/background saves; send `playing: true` while playing. Omitted `playing` retains the legacy episode-playback behavior, including final transition checkpoints. A rejected/stale progress save does not change either field. Reads never select a mode; source changes preserve the manual queue and episode positions.

On explicit Resume, use `last_source === "music"` to start My Supermix with the music `radio` command; otherwise resume the saved episode/queue position. Do not auto-play merely because state was fetched. The web uses this same rule. With no state, both fields are `null` and the existing empty queue fallback remains intact.

### POST /drive

Same `rml_` bearer authentication, error format and `Cache-Control: private, no-store` as `/queue`. Send JSON:

```json
{ "minutes": 20, "mode": "Daily Mix" }
```

`minutes` must be exactly **10, 20, 30, 45, 60 or 90** (numbers, not strings). `mode` must be exactly **Daily Mix**, **Learning Drive**, **Morning Drive** or **Deep Dive**. Both fields are required and unknown fields are rejected. Invalid fields/JSON: 400 `{ "ok": false, "error": "Invalid request." }`; missing/invalid/revoked token: 401. The existing JSON content-type and 40,000-byte limits apply (415/413).

The Home page's **Build My Drive** and this endpoint call the same owner-scoped server helper. For 20 minutes it first reads this owner's `morning_programs` for `dailyMixDay()` (Eastern day), keeps usable owner/non-sample audio in `drive_ids` order, and ignores mode when that prepared list is usable. If none remain, or for another duration, it calls the unchanged `buildDrive(episodes, minutes, speed, false, mode)` algorithm. The fallback list matches the web account list: newest 500 non-sample owner episodes, then older queue/current references in the same database order. The budget uses `profiles.playback_speed` (the saved other-content speed), not the currently playing podcast speed. Only manually queued podcasts qualify in the ordinary algorithm.

Drive preparation makes **no listening-state write**, whether the selection is empty or nonempty. Queue order, current episode, progress, completion, bookmarks, both speed preferences and the playback writer remain unchanged. The main queue is manual: selecting or preparing programming must not automatically add component episodes or start playback.

Response 200 is exactly the unchanged `/queue` body, including owner-scoped positions/bookmarks, `current_queue_index`, `playback_updated_at` and the same single batch of six-hour signed audio links, plus:

```json
{ "drive_ids": ["<UUID>"], "prepared": true, "drive_seconds": 1123 }
```

`prepared` is true only when the prepared 20-minute list was used. `drive_seconds` is the sum of selected source durations divided by the saved speed, rounded up. An empty drive returns `drive_ids: []`, `prepared: false`, `drive_seconds: 0` alongside the unchanged queue response. A retry does not alter the queue or claim playback. Android must not insert `drive_ids` into its local queue or send a takeover merely because this response arrived. Playback requires a separate explicit Play action; queue additions require a separate explicit Add action. Single-recording drive output is pending the owner's choice of assembling original recordings versus narrating a new program; `drive_ids` currently represents selection only, not an assembled audio file.

### POST /preferences

Same `rml_` bearer authentication and private/no-store response headers as the other listener routes. Send `Content-Type: application/json`:

```json
{ "playback_speed": 1.3 }
```

The speed must be a finite JSON number between **0.5 and 3**, inclusive. Missing speed, strings, null, nonfinite numbers, out-of-range values and unknown fields return 400 `{ "ok": false, "error": "Invalid request." }`. Missing/invalid/revoked token returns 401 `{ "ok": false, "error": "Unauthorized" }` before any preference access.

Only `profiles.playback_speed` for the authenticated device's user is updated; request input cannot select an owner or change other preferences. Response 200 contains the value read back after saving:

```json
{ "ok": true, "playback_speed": 1.3 }
```

GET `/whoami`, `/episodes` and `/queue` return this shared value at the top level. The Android client should apply it as the player's playback rate and submit speed changes here. Missing/unavailable profiles return a generic 503 rather than an invented speed or successful save. The web player reads the same saved preference on its next account refresh.

### POST /clips

Same `rml_` bearer authentication, JSON content type, error format and `Cache-Control: private, no-store` headers as the other listener routes. Saves a moment to the same private `public.listening_clips` collection used by the web player's Clip button.

```json
{ "clip_id": "<client-generated UUID>", "episode_id": "<UUID>", "position_seconds": 123.456 }
```

Both IDs must be UUIDs. Position must be a finite JSON number from **0 through 172800**, inclusive, measured in source-audio seconds. Do not apply playback speed or round to minutes. Storage uses `numeric(12,3)` (millisecond precision); the response returns the stored position. Missing/malformed IDs, missing/nonfinite/out-of-range positions, unknown fields, or a missing/foreign/sample episode return **400**, never 404. Missing/invalid/revoked token returns 401 before private access.

Save one stable `clip_id` with each offline marker and reuse it on retries. The server derives the user from the authenticated device and checks the episode belongs to that user and has `is_sample = false`. It upserts `{ id: clip_id, user_id, episode_id, position_seconds }` using `onConflict: "id", ignoreDuplicates: true`. A duplicate owned clip returns 200 without modifying its episode, timestamp or note; its original stored position is returned even if the retry sends a different position. The requested episode must still pass validation on retries. An ID belonging to a different user returns 400 without changing that clip or revealing its position. Storage failures return a safe 503; no caller-selected user is accepted.

200 response:

```json
{ "ok": true, "clip_id": "<UUID>", "position_seconds": 123.456 }
```

These clips appear in the existing web Clips list; this endpoint does not alter playback, progress, queues or speed.

### POST /progress

JSON `{ "episode_id": "<UUID>", "position_seconds": 123.456, "completed": false }`. Position finite and non-negative (safety bound 10,000,000 seconds); completion must be boolean. Atomically upserts private playback progress and changes current episode in listening state, preserving queue order. 200 `{ "ok": true }`; 404 if episode is unavailable/not owned/sample. Client should save periodically and on playback transitions, not every audio tick.

#### Seamless handoff (Android client adoption required)

`GET /queue` and `/episodes` additionally return `current_queue_index` (zero-based index in returned `queue_ids`, or null for an unqueued/unavailable current episode) and `playback_updated_at` (server timestamp, or null). Use `/queue` before resuming: it includes the current episode even when unqueued and every queued track's `position_seconds`. Restore queue order exactly; select `current_episode_id`, not the first item, and seek to that episode's source position **before** starting audio. Do not apply speed to positions, round to minutes, or restart a nearly completed track during a handoff.

`POST /progress` now optionally accepts `takeover: boolean`. Send `true` once on the user's explicit Play/resume/handoff action; send `false` on subsequent periodic saves, pause, seek, backgrounding and track transitions while this device owns playback. A different active device causes a `409` with `Playback moved to another device. Refresh the queue before resuming.` Stop local audio and timers, discard pending stale progress, and refresh `/queue`; never retry a conflict with `takeover: true` automatically. Serialize saves so an older request cannot finish after a newer one. Save source milliseconds at least every five seconds while playing and flush immediately on pause, seek, track change and backgrounding. Save the old track before changing to the new track.

Omitting `takeover` retains the legacy progress behavior for backwards compatibility; **older Android clients do not have stale-writer protection** until they adopt this protocol. Browsing `/queue` never claims playback. No native Android source is in this project, so this contract is the required handoff for that app.

Web players listen to private owner-only playback notifications and refresh on focus/reconnection. A remote handoff pauses the older web player and restores the remote queue/current track/position without auto-playing. Web saves queue/current track/progress atomically, keeps per-track source positions to three decimal places, and sends queue edits only when the queue actually changes (progress saves cannot overwrite queue order). Unloading an app forcibly or losing connectivity before the last save can still leave up to the five-second checkpoint gap; a confirmed pause/background flush is the exact handoff point.

### POST /episodes/{id}/make-audio

No body required. Queues priority `now` through the existing atomic home-worker enqueue rules. The episode must belong to this owner, be non-sample, script-final, have valid spoken text, and not be a publisher podcast. A failed job with no audio uses the same retry behavior as web Play. No cloud TTS and no worker credential changes. 200 `{ "ok": true, "audio_status": "waiting" }` (or current `ready`/`making`/`failed`/`none`). Ineligible/unavailable: 400. Poll `/episodes` while waiting; don't repeatedly enqueue.

## POST /voice-notes

Generate one UUID per capture and reuse it on every retry. Both forms require original `captured_at` ISO 8601 with offset (including `Z`). Never include user IDs.

### Recognized text

`Content-Type: application/json`:

```json
{ "capture_id": "<UUID>", "captured_at": "2026-12-06T20:00:00-05:00", "source": "voice_search", "transcript": "An idea for my next blog post." }
```

Trimmed transcript 1–8,000 characters. Unknown fields rejected. Text is data, not an assistant command.

### Recorded audio

`multipart/form-data` with exactly `capture_id`, `captured_at`, `source` (`car_mic` or `phone_mic`), `audio` (nonempty `audio/mp4` AAC, at most 4 MiB, at most 120 seconds). Record an ordinary nonfragmented M4A/MP4 container with movie duration and AAC sample metadata; container duration is validated server-side before existing transcription runs. Multipart overhead capped at 16 KiB. No arbitrary media URLs accepted.

A capture lease serializes transcription. Existing transcript retries skip transcription; a simultaneous in-flight capture answers 409 `Capture in progress. Retry the same capture ID.` Do not generate a new ID for this response. A duplicate with changed text answers 409; a foreign capture UUID answers a generic conflict without exposing content. Transcription failure answers 502 `{ "ok": false, "error": "Transcription failed. Retry the same capture ID." }`, stores no half-made draft and releases the lease. Crash leases expire in three minutes; an unknown Gateway outcome can incur another transcription charge when retried.

Success 200:

```json
{ "ok": true, "capture_id": "<UUID>", "transcript": "...", "delivery": "sent" }
```

Delivery: `sent`, `pending` or `failed`. A private MickeyRadio draft is durable before sending to MickeyNotes. A pending/failed delivery is still a successfully saved capture; retry it with the original ID rather than creating a second note.

## MickeyNotes delivery and retries

Fixed create-only endpoint: `POST https://mickeynotes.com/api/public/radio-capture/v1/voice-notes`, bearer `mnc_<64 hex>`, JSON `{ capture_id, transcript, captured_at }`. The read-only MickeyNotes connection is never used for writes. Follow MickeyNotes `docs/mickeyradio-capture-api.md`:
- 201/200 validated receipt = sent, including deleted duplicate (`note: null`), never recreate it.
- Network/timeouts/unconfirmed receipts/5xx = pending, same ID/text on retry.
- Other HTTP errors, including 400/401/409/413/415 = failed with status-only error code, never automatically retry permanent errors.
- Attempts, status-only last error, original capture time, delivered time and returned note ID persist privately. Delivery leases prevent parallel sends; transcript/capture time freeze when delivery begins.
- Managed authenticated callback `/api/public/jobs/voice-note-delivery` runs every 15 minutes (96 checks/day), at most ten due notes per invocation, sequentially. Backoff 15, 30, 60, 120, 240 minutes then capped six hours. Stops automatic retries after 24 hours; failed notes show **Retry** in recent web voice notes. Manual retry after a failed window starts a new bounded delivery window. Already sent notes are never resent by the delivery service.
- Every web kept/send path uses the same durable drafts and delivery service. Existing historical captures may be safely reconciled through MickeyNotes duplicate handling.

Secret: `MICKEYNOTES_CAPTURE_KEY`, added via the secure secret form, never chat/code. It is configured in this request. For later replacement, Project Settings → Secrets → `MICKEYNOTES_CAPTURE_KEY`; enter the separate Voice notes key from MickeyNotes → Assistant → Settings → MickeyRadio. The existing `MICKEYNOTES_VOICE_NOTE_KEY` remains a compatibility fallback when the new secret is absent, preserving the already connected web capture integration. If neither exists, retain pending notes and show **MickeyNotes key not set** in Settings. New secret values reach preview immediately and production on the next publish.

## Verification / remaining device check

Queue/signing tests cover queue order, current-episode inclusion without duplication, identical episode DTOs, deleted/foreign/sample exclusion, missing state, missing-token 401, and nonpaged results. Both queue and episode paths are tested for one deduplicated six-hour signing batch, response-path matching, unchanged publisher links, foreign-path refusal and failed/incomplete-batch errors. Physical Android queue retrieval and playback remain unverified until publication and client adoption.

Station-browsing tests cover registry order, empty stations, title-cased unregistered IDs, separate publisher-podcast counts, HTTPS/null artwork, station filtering before offset/limit, unknown-ID 400 responses, sample exclusion, and owner isolation. Live temporary Cloud fixtures exercise the actual `/stations` and filtered `/episodes` HTTP routes, private-path/HTTPS availability counts, empty audio, newest ordering, offset paging, non-owner device refusal and revocation; fixtures are removed afterwards.

Compatibility review: `/episodes` without filters retains its combined collection, default limit, ordering, fields, signed audio behavior and owner-validated current/queue IDs. Individual episode make-audio, progress, whoami, linking, capture and scheduled note delivery retain their existing handlers and atomic operations. Web station pages and the separate podcast inbox were read to confirm presentation; neither is changed. The home-worker routes, credentials, stored episodes, queues and delivery records are unchanged. Station totals are read-only in `listener_station_counts`, executable only by the server; existing owner permissions are unchanged.

Tests exercise malformed/revoked/worker tokens, expired/reused/concurrent code exchanges, per-IP limit, owner isolation, capture/delivery leases, duplicate capture IDs without retranscription, immutable text, backoff/24-hour expiry, MickeyNotes 401/409/5xx and receipt handling. Real Cloud synthetic fixtures are removed after checks; no personal notes are created by tests. Browser fixtures cover Chrome linking controls, Settings dates/unlink, web delivery statuses/retry, mobile layout, and actual anonymous/non-Google server rejection. Android installation, Chrome scheme handoff, AAC capture, Android Auto playback and a real owner voice-note delivery still need the owner's physical device after publishing.

## Separate podcast speed and finished items (added)

- `/whoami`, `/episodes`, `/queue`, `/drive` and `/preferences` responses also include `podcast_playback_speed` (0.5–3, from `profiles.podcast_playback_speed`). Use it for episodes with a non-null `publisher`, `station_id = podcasts`, or `station_id = chapter` (Chapter Walk); use `playback_speed` for everything else. Each `/episodes` and `/queue` episode now includes additive `playback_speed_kind: "podcast" | "other"`. The web player follows the same rule. Android must adopt this classification; older clients may still use other-content speed for Chapter Walk.
- `POST /preferences` accepts `playback_speed`, `podcast_playback_speed`, or both (at least one, each finite 0.5–3, else 400). Change only the speed for the kind of item playing.
- When `POST /progress` saves `completed: true`, the server removes that episode from the shared queue (`queue_ids`), matching the web player. It remains in progress history ("Recently listened" on web). Clients should drop it from their local queue and move to the next item; the next `/queue` read reflects the removal.

### Drive programs (single recording)
`POST /drive` also returns `segment_ids`, `program_episode_id` and `program_status` (`ready` | `preparing` | `unavailable`). When `ready`, `drive_ids` is exactly `[program_episode_id]`, one continuous recording narrated by the home PC; otherwise `drive_ids` lists the playable segments. Podcasts are never merged into the program. Never enqueue these IDs automatically.

## Spotify upcoming songs and shuffle

`GET /api/public/listener/v1/music/playback` returns `{ "ok": true, "data": { "state": ..., "radio": ..., "devices": ..., "up_next": [...] } }`. The owner-authenticated web playback function returns the same inner fields.

`data.up_next` contains only the first three upcoming songs from Spotify's `GET /me/player/queue`, in Spotify order (including duplicates), not the saved Supermix playlist order. Each song is `{ spotify_id, candidate_id, title, artist, duration_ms, artwork_url }`: `candidate_id` matches an owner-owned `music_candidates` row by Spotify ID, or is `null`; artists are joined with `", "`; `artwork_url` is the album's first image URL if HTTPS, otherwise `null`. Candidate lookup is batched and read-only. A missing/unreadable queue returns `[]` without failing playback; a candidate lookup failure retains songs with null candidate IDs.

`data.state.shuffle_state` passes through Spotify's boolean when provided; a missing value is unknown, not `false`. `state` remains `null` when there is no active playback. Players should prefer `up_next` to predict the next song; an empty array does not imply that playback has ended. When shuffle is on and no actual queue is available, display “Next song…” rather than guessing from playlist order.

The `radio` command disables shuffle using `PUT /me/player/shuffle?state=false` with the selected `device_id`, when specified, before starting My Supermix or transferring an already-playing Supermix. A shuffle-setting failure does not prevent playback. Ordinary Play/Next/Previous commands do not change shuffle.

## Full native client: queue, library, clips and podcasts

Everything below follows the common authenticated contract: `rml_` bearer, owner derived only from the linked device, `{ "ok": true, ... }` / `{ "ok": false, "error": "..." }`, `Cache-Control: private, no-store`, JSON bodies up to 40,000 bytes, unknown fields rejected with 400. Path IDs must be UUIDs (400 otherwise). Each endpoint calls the same server helper or database rule as the web app.

**Episode object.** Every `episode` / `episodes` entry is the `/queue` DTO, with audio links signed in one batch. It now also carries two additive fields everywhere: `published_at` (feed release time, or null) and `inbox_state` (`new` | `queued` | `archived` for podcasts, null otherwise).

### Queue

#### PUT /queue

Request: `{ "queue_ids": ["<uuid>", ...], "base_updated_at": "<ISO time>" }` — at most 500 IDs; `base_updated_at` optional.

Response 200: exactly the `GET /queue` body, read after the save.

- Saves only the order. The current episode, saved positions and the active playback device are untouched, so this covers add, remove, reorder, play next and clear (`[]`) without taking playback over.
- IDs that are samples, belong to someone else, or are unknown are dropped silently; repeats keep their first position.
- `GET /queue` now returns `queue_updated_at`, the time the queue order last changed. Send that value as `base_updated_at`. **409** `{ "ok": false, "error": "The queue changed on another device. Refresh the queue and try again." }` means the queue changed after your base; re-read `/queue`, reapply the edit, retry. Nothing is written on 409.
- The base is compared with the last *queue* change, at millisecond precision. Progress saves move `playback_updated_at` every few seconds but never cause a 409. A `playback_updated_at` value is also accepted as a base (it is never older than `queue_updated_at` from the same read). Omit the base to save unconditionally.
- Podcast inbox states follow the queue automatically, as on the web.

#### POST /episodes/{id}/listened

No body. Response 200: `{ "ok": true, "episode_id": "<uuid>", "completed": true }`. Saves progress as completed at the episode's full length and removes it from the queue (the web's "Mark as listened"). 404 `Episode not available.` for sample, foreign or unknown IDs.

#### GET /recent?limit=20

`limit` 1–50, default 20. Response 200: `{ "ok": true, "episodes": [<episode>, ...] }` — completed episodes that are not in the queue, most recently finished first (the web's "Recently listened").

### Library

#### POST /episodes/{id}/saved

Request: `{ "saved": true }`. Response 200: `{ "ok": true, "saved": true }`. Idempotent in both directions. 404 for sample, foreign or unknown IDs.

#### GET /episodes — new optional `q` and `view`

- `q`: 1–100 characters, matched case-insensitively against title and description in the database. `%` and `_` are literal.
- `view`: `all` (default) | `saved` | `unfinished`. `unfinished` is the web's "Continue listening": started, not completed, under 95% of the real duration.
- Both combine with `limit`, `offset` and `station_id`. Order stays newest `created_at` first. `saved` and `unfinished` consider the 1,000 most recent bookmarks / started episodes.
- Absent parameters leave the existing response unchanged. Invalid values answer 400.

#### POST /episodes/{id}/make-audio — optional `{ "remake": true }`

No body keeps the existing behaviour. `{ "remake": true }` queues a new recording at background priority, replacing the current one when it finishes (the web's "Remake audio"). Response unchanged: `{ "ok": true, "audio_status": "..." }`.

### Clips

#### GET /clips?page=1&archived=false

`page` starts at 1, 30 per page, newest first; `archived` is `true` or `false` (default). Response 200:

```json
{ "ok": true, "count": 31, "clips": [{
  "id": "<uuid>", "episode_id": "<uuid>", "position_seconds": 123.456,
  "note": "", "context_text": "…", "phrases": [{ "text": "…", "start": 118.2, "end": 123.1 }],
  "created_at": "2026-12-10T00:00:00Z", "archived": false, "episode": { /* episode object, or null */ }
}] }
```

`count` is the total for the chosen `archived` value. `phrases` are the measured follow-along phrases in source seconds, empty until prepared. `context_text` is empty until the web has prepared it; this API does not start transcription.

#### PATCH /clips/{id}

Request: `{ "note": "up to 4000 characters", "archived": true }` — either or both. Response 200: `{ "ok": true, "clip": { "id": "<uuid>", "note": "…", "archived": true } }`. 404 `Clip not found.` when the clip is not the owner's.

#### DELETE /clips/{id}

Response 200: `{ "ok": true }`, also when the clip was already gone.

### Podcasts

#### GET /podcasts/inbox?state=new&page=1

`state`: `new` (default) | `queued` | `archived`; `page` starts at 1, 30 per page, newest release first. Response 200: `{ "ok": true, "episodes": [<episode>, ...], "count": 42 }`.

#### POST /podcasts/episodes/{id}/curate

Request: `{ "action": "new" | "queued" | "archived" }`. Response 200: `{ "ok": true, "id": "<uuid>", "state": "queued" }`. `queued` also appends the episode to the queue; `new` and `archived` remove it, exactly as on the web. 404 `Podcast episode not available.` for non-podcast, foreign or unknown IDs; 409 `The queue is full.` at 500 items.

#### GET /podcasts/feeds

Response 200: `{ "ok": true, "feeds": [{ "id": "<uuid>", "title": "…", "url": "https://…", "artwork_url": "https://… or null", "last_checked_at": "<ISO time or null>" }] }`, newest subscription first.

#### POST /podcasts/feeds

Request: `{ "url": "https://example.com/feed.xml" }`. Response 200: `{ "ok": true, "feed": { ...as above }, "added": 4 }`. Subscribing again to the same address refreshes it instead of duplicating.

- The server reads and parses the feed itself; no reader snapshot is accepted from the phone. For safety it reads through MickeyRadio's fixed public feed reader and never contacts the feed's own host.
- 400 `Use a public HTTPS podcast feed address.` for non-HTTPS, credentialed, IP-literal or private addresses.
- 422 with a plain reason when the feed was read but has nothing playable.
- 503 when the reader or storage is temporarily unavailable. Retrying is safe and never duplicates episodes.

#### POST /podcasts/feeds/{id}/refresh

No body. Response 200: `{ "ok": true, "added": 2 }`. 404 `Subscription not found.`; 422 / 503 as above.

#### DELETE /podcasts/feeds/{id}

Response 200: `{ "ok": true }`. Existing episodes and clips are kept.

## Home, station preparation, feedback, remake and Chapter Walk

Same contract as above: `Authorization: Bearer rml_…`, the owner always comes from the linked device, every response is `private, no-store`, and errors are `{ "ok": false, "error": "plain message" }` with 400 bad input, 401 unlinked, 404 not yours or missing, 409 busy, 503 safe to retry. `<episode>` is the `/queue` episode object. Each write below calls the helper the web uses.

Two shared objects:

- `<preparation>`: `{ "status": "preparing" | "ready" | "failed" | "paused", "message": "short plain text" }` or `null` when nothing is prepared or expected for that item today. Messages are the web's own labels, for example `Writing your program`, `Waiting for home PC`, `Home PC is recording`, `Ready to listen`, `Recording failed · retry available`, `Preparation paused · check AI access or credits`.
- Every `<episode>` now also has `"rating": "up" | "down" | null` and `"difficulty": "too_easy" | "too_hard" | null`.

### GET /home

No parameters. Response 200:

```json
{
  "ok": true,
  "day": "2026-12-20",
  "listen_now": { "source": "episode" | "music" | null, "episode": <episode> | null, "reason": "Your prepared 20-minute drive is ready." },
  "automatic_preparation": { "paused": false, "message": null },
  "home_pc": { "paused": false, "last_seen_at": "<ISO time or null>" },
  "stations": [{ "station_id": "brain", "station_name": "Brain Gym", "preparation": <preparation> }],
  "drives": [{ "minutes": 20, "preparation": <preparation>, "duration_seconds": 1180, "episode": <episode> | null }],
  "chapter_walk": [{ "book_slug": "luke", "chapter": 6, "mode": "normal" | "deep" }],
  "queue": { "count": 3, "first": <episode> | null },
  "fresh": [<episode>, ...],
  "daily_mix": { "title": "Daily Mix · 2026-12-20", "total_seconds": 412, "preparation": <preparation>, "episodes": [<episode>] } | null
}
```

- `day` is the owner's Eastern date; everything is for that day.
- `listen_now` is the first playable thing in the web's Listen now order: `source: "music"` with no episode when My Supermix was last (`Resume My Supermix.`); otherwise the unfinished current episode (`Pick up where you left off.`), a ready prepared drive, the first queued recording (`First in your queue.`), then today's newest finished station recording (`Fresh today from <station>.`). `source: null` with `Nothing is ready yet. …` when none applies. The web shows these as cards rather than one pick; this is the same order.
- `automatic_preparation.paused` is true when the home PC is paused in Settings, or when an edition was stopped by an AI access or credit problem; `message` says which and names the station and day. Preparing that station again resumes it.
- `stations` lists every registry station in order. Chapter Walk Radio is always `null` (it only plays existing recordings). The Morning Brief reports the Daily Mix.
- `drives` has one entry per automatic drive length; `duration_seconds` is the recording's real length (0 until recorded). Playing one never changes the queue.
- `chapter_walk` holds up to three most recently played books for the Continue cards; start one with `POST /chapter-walk/books/{slug}/start`.
- `fresh` holds up to four of today's finished station recordings (no drives, no podcasts).
- `daily_mix` is `null` until today's mix exists. It is one combined recording; `total_seconds` is 0 until recorded.

503 `Preparation status unavailable.` or `Home unavailable.`

### POST /daily-mix

No body. Builds today's mix exactly as the web's Build My Daily Mix does (an existing mix is reused, a failed recording is requested again). Response 200: `{ "ok": true, "daily_mix": { ...as in /home }, "warnings": ["Weather was left out."] }`. 409 `Today's Daily Mix is already being prepared.` while its recording is waiting or being made. 503 with a plain reason when nothing could be prepared; retrying is safe and never duplicates the mix.

### GET /stations — new `preparation`

Each station gains `"preparation": <preparation>` (the same object as `/home`), `null` for Chapter Walk Radio, Podcasts and unregistered stations, and `null` for every station if preparation could not be read.

### POST /stations/{id}/prepare

`{id}`: `brain`, `curiosity`, `spanish`, `people` or `technology`. No body. Does what the web's Prepare today's edition does: one edition per station per day, so a second call the same day returns the existing one (and requests its recording again if that failed) rather than writing another. The call waits while the script is written, which can take a minute or two.

Response 200: `{ "ok": true, "status": "preparing" | "ready" | "failed" | "paused", "message": "…", "episode_id": "<uuid or null>" }`. A failed or paused attempt is a 200 with that status and the reason, for example `Add interests in Settings or send a curiosity question.` 409 `This station's edition is already being written.` 404 `This station has no edition to prepare.` for any other station (use `POST /daily-mix` for The Morning Brief). 503 when nothing was recorded; retrying is safe.

### POST /episodes/{id}/feedback

Request: `{ "rating": "up" | "down" | null, "difficulty": "too_easy" | "too_hard" | null }` — either or both; `null` clears that answer. `up` and `down` are the web's More like this and Less like this; they and the difficulty answers steer future editions of that station in the same way. Response 200: `{ "ok": true, "rating": "up" | "down" | null, "difficulty": "too_easy" | "too_hard" | null }` (both current answers). 404 `This recording cannot receive feedback.` for samples, podcasts, unknown and foreign episodes. 400 for anything else, including `reason` (see below).

### POST /episodes/{id}/remake

Optional request: `{ "request_id": "<uuid>" }`. Does what the web's Remake content does: writes a separate new edition and sends it to the home PC; the original recording and the queue are untouched. Send your own `request_id` and reuse it when retrying so a retry continues the same remake instead of starting (and paying for) another; without one the server makes one up and returns it. The call waits while the script is written.

Response 200: `{ "ok": true, "status": "preparing" | "ready" | "failed" | "paused", "message": "…", "episode_id": "<uuid of the new edition, or null>", "request_id": "<uuid>" }`. 404 `Only generated station editions can be remade.` for samples, podcasts, foreign and unknown episodes, and for stations whose episodes are not written by MickeyRadio (Chapter Walk Radio, The Morning Brief). 409 `This remake is already being written.` 400 for `instructions` (see below).

### Chapter Walk

The phone only talks to MickeyRadio; the server reads Chapter Walk with its own key. Nothing here changes Chapter Walk, counts as a review, or generates audio. A recording becomes playable by importing it, which returns an `<episode>`; the phone then plays it or adds it to the queue with `PUT /queue`. 404 `This Chapter Walk item is not shared or no longer exists.`; 503 `Chapter Walk is temporarily unavailable. Try again.`

#### GET /chapter-walk/books

Response 200: `{ "ok": true, "books": [{ "slug": "luke", "name": "Luke", "chapter_count": 24, "palace": { "name": "…", "description": "…" } | null, "position": { "chapter": 6, "mode": "normal" | "deep" } | null }] }`. `position` is the remembered chapter for whole-book listening.

#### GET /chapter-walk/books/{slug}

Response 200: `{ "ok": true, "book": { "id": 3, "slug": "luke", "name": "Luke", "chapter_count": 24 }, "palace": { "name": "…", "description": "…", "sensory_signature": "… or null" } | null, "chapters": [{ "id": 412, "number": 6, "anchor": "…", "summary": "…" }], "position": { "chapter": 6, "mode": "deep" } | null }`.

#### POST /chapter-walk/books/{slug}/start

Request: `{ "mode": "normal" | "deep", "chapter": 7 }`. `chapter` is optional: leave it out to continue the remembered chapter (or chapter 1), send the next or previous number to advance, send `1` to restart the book. Response 200:

```json
{ "ok": true, "episode": <episode>, "session": { "slug": "luke", "name": "Luke", "mode": "deep", "chapter": 6, "chapter_count": 24, "previous_chapter": 5, "next_chapter": 7 } }
```

Play `episode` from the beginning (the chapter always restarts) at the podcast speed. The remembered chapter moves to this one only on a 200. `previous_chapter` / `next_chapter` are `null` at the ends. 404 with the plain reason, for example `Luke 7: the Normal recording is missing. Nothing was skipped or generated.` — stop and show it; do not skip ahead. The queue is not changed.

#### GET /chapter-walk/lineup

Today's due reviews first, then new chapters. Response 200: `{ "ok": true, "generated_at": "<ISO time>", "items": [{ "kind": "review" | "new", "book": { "slug": "luke", "title": "Luke" }, "chapter": { "id": 412, "number": 6, "title": "…" }, "due_at": "<ISO time or null>", "recordings": { "normal": true, "deep": false } }] }`. To play the lineup as the web does, import each item with a recording (Normal when it exists, otherwise Deep), in order, and put the returned episodes at the front of the queue.

#### GET /chapter-walk/chapters/{id}

`{id}` is the chapter's numeric `id`. Response 200: `{ "ok": true, "chapter": { "id": 412, "number": 6, "book": { "slug": "luke", "name": "Luke" }, "anchor": "…", "summary": "…", "quick_summary": "…", "key_verse": "…", "number_person": "…", "locus": { "name": "…", "description": "…" } | null, "scene": "…", "number_tie": "…" }, "recordings": { "normal": true, "deep": false } }`.

#### POST /chapter-walk/chapters/{id}/import

Request: `{ "mode": "normal" | "deep" }`. Saves the existing recording to the owner's Chapter Walk Radio station (the same episode every time for a chapter and mode) and returns `{ "ok": true, "episode": <episode> }`. The server measures the length itself. 404 `No existing chapter walk recording is available. …` when there is no recording in that mode.

### Not exposed, and why

- **Feedback `reason`**: the web keeps no reason with feedback and nothing reads one when writing future editions, so it is rejected with 400 rather than accepted and dropped.
- **Remake `instructions`**: the web's Remake content takes no instructions and the script writers have no input for them, so it is rejected with 400.
- **Build a different drive** on Home is already `POST /drive`; **choosing automatic drive lengths** is not exposed (it was not requested).
- **Chapter Walk recording addresses** are never returned before import, so the phone plays only owner episodes.
- **Preparing The Morning Brief or Chapter Walk Radio** through `/stations/{id}/prepare`: they have no written edition; use `POST /daily-mix` and the Chapter Walk imports.

Web changes made for sharing only (no behaviour change): feedback, remake and the remembered Chapter Walk chapter now save through the same server helpers the phone uses.

## Create, Settings and recent voice notes

Same contract as above: `Authorization: Bearer rml_…`, the owner always comes from the linked device, every response is `private, no-store`, and errors are `{ "ok": false, "error": "…" }` with 400 (invalid input), 401 (not linked), 404 (not yours or missing), 409 (busy or duplicate) or 503 (safe to retry). Unknown body fields are rejected with 400. Each write goes through the same server helper or database rule as the web.

### GET /create/options
```json
{ "ok": true,
  "stations": [{ "id": "morning", "name": "The Morning Brief" }, { "id": "curiosity", "name": "…" }],
  "privacy": [{ "value": "general", "label": "General" }, { "value": "personal", "label": "Personal — only for me" }, { "value": "confidential", "label": "Confidential — sensitive information" }],
  "limits": { "title": { "min": 1, "max": 120 }, "script": { "min": 20, "max": 1800 } } }
```
Stations are the seven the web's Create page offers, in its order. The web preselects `curiosity` and `personal`. Limits count characters after trimming.

### POST /create
Body: `{ "title": "1–120", "script": "20–1800", "station_id": "<id from options>", "privacy": "general"|"personal"|"confidential", "request_id": "<uuid, optional>" }`.

Does what the web's "Send to home PC" does: saves the final script as a private episode and queues it for the home PC as a preload. No cloud narration.
```json
{ "ok": true, "message": "Your script is saved and waiting for your home PC. Open your library to Play now.", "episode_id": "<uuid>" }
```
- `request_id`: reuse the same value when retrying. The same ID with the same title, script, station and privacy returns the first `episode_id` and creates nothing new. The same ID with different content is 409. Without `request_id`, every call creates a new episode, as on the web.
- 400 `{ "ok": false, "error": "Add at least 20 characters of spoken text to your script.", "message": "<same>", "episode_id": null }` when the script has nothing to speak after stage directions and markup are removed (the web shows this message).
- 400 for any other invalid field, 415 unless `application/json`, 503 if it could not be queued (retry with the same `request_id`).

### GET /profile, PATCH /profile
```json
{ "ok": true, "display_name": "Mickey", "interests": "…", "spanish_level": "elementary",
  "spanish_levels": [{ "value": "beginner", "label": "Beginner (A1)" }, { "value": "elementary", "label": "Elementary (A2)" }, { "value": "intermediate", "label": "Intermediate (B1)" }, { "value": "upper_intermediate", "label": "Upper intermediate (B2)" }, { "value": "advanced", "label": "Advanced (C1)" }] }
```
`PATCH` takes any of `display_name` (0–120 characters), `interests` (0–4000) and `spanish_level` (one of the values above); at least one is required. Only the fields sent change. Text is saved as sent, not trimmed, as on the web. Returns the same body as `GET`.

### GET /worker, PATCH /worker
```json
{ "ok": true, "paused": false, "preload_count": 3, "preload_choices": [0,1,2,3,4,5,6,7,8,9,10],
  "last_seen_at": "2026-12-20T09:00:00+00:00", "status_message": "Worker token active", "heartbeat_message": null }
```
- `status_message`: `"Worker token active"` or `"No worker token yet"`, the web's heading.
- `heartbeat_message`: `"Home PC has not checked in yet."` when `last_seen_at` is null. Otherwise null: the web prints `Last heartbeat: <date in the device's own format>`, so format `last_seen_at` on the phone.
- `PATCH` takes `{ "paused"?: boolean, "preload_count"?: <one of preload_choices> }`, at least one. It saves the setting and then refreshes upcoming preloads, as the web's Pause / Resume worker and "Upcoming episodes to preload" do. Returns the same body as `GET`. Pausing stops new claims; audio already being made can finish.
- Worker tokens are never returned, created, replaced or revoked here. Those stay on the web.

### GET /voice-notes?limit=20
`limit` 1–50, default 20 (the web lists 20). Newest first.
```json
{ "ok": true, "notes": [{ "id": "<capture uuid>", "created_at": "…", "transcript": "…", "delivery": "sent"|"pending"|"failed", "error": "…"|null, "can_retry": true }] }
```
- `can_retry` is true for every note that is not `sent`, as on the web (its button reads "Retry" for `failed` and "Send or retry this note" for `pending`).
- `error` is a plain sentence when delivery failed or was refused (for example "MickeyNotes refused the key. Replace the separate voice-note key, then retry."), otherwise null. Raw provider errors are never returned.

### POST /voice-notes/{id}/retry
No body needed. Does what the web's Retry does: one manual delivery attempt for the same capture ID, so MickeyNotes never receives a second copy.
```json
{ "ok": true, "note": { "id": "…", "created_at": "…", "transcript": "…", "delivery": "sent", "error": null, "can_retry": false }, "message": "Saved as a private note in MickeyNotes." }
```
- A note that is already `sent` is returned unchanged and is not sent again.
- A retry that does not get through is still 200, with `delivery` `pending` or `failed` and the reason in `message`.
- 404 when the note is not yours or does not exist, 409 while a delivery of the same note is in progress (about two minutes), 503 when delivery could not be attempted.

### Not exposed
- Creating, replacing or revoking the home PC worker token, and the token itself: web only, by design.
- Linking or unlinking phones, appearance, sign-out: web only. Playback speeds are already in `/preferences`.
- Recording and keeping a new voice note is the existing `POST /voice-notes`.

## Music management (the web's Music screen)

All under `/api/public/listener/v1/music/`, same `rml_` bearer; the owner is always the linked device's owner. Every write calls the helper the web's Music screen calls (`music-manage.server.ts`, `music.server.ts`, `music-library.server.ts`, `music-spotify.server.ts`). Playback, feedback (like, dislike, exclude, snooze, restore) and the older `/music/status|preferences|stations|favorites|exclusions|mixes|generate|sync|resolve|discovery` routes are unchanged.

Envelope, as on the other music routes: success `{ "ok": true, "data": … }`, failure `{ "ok": false, "error": { "code": "…", "message": "plain sentence" } }`.

| Status | Meaning |
| --- | --- |
| 400 `invalid_input` | Bad or unknown field, bad ID, bad query. Unknown fields are refused, not ignored. |
| 401 `unauthorized` | This phone is not linked. Never used for Spotify problems. |
| 403 `library_permission_required` / `capability_unavailable` | Spotify refused (reconnect on the web to allow Liked Songs; or Spotify does not allow the action). |
| 404 `not_found` | Not yours or does not exist. |
| 409 | `not_connected` ("Connect Spotify first."), `reconnect_required`, `duplicate`, `station_not_published`, `empty_pool`, `library_changed`, `changed_collection`. Fix the cause, do not blindly retry. |
| 415 `content_type` | Body sent without `application/json`. |
| 429 `spotify_rate_limited` | Wait as the message says. |
| 503 | `storage_failed`, `provider_uncertain`, `music_unavailable`: safe to retry (see each route). |

Shared shapes:
```json
// track
{ "id": "<candidate uuid>", "title": "…", "artist": "…", "album": "…", "artwork_url": "https://i.scdn.co/…"|null, "spotify_uri": "spotify:track:…"|null }
// candidate = track plus
{ "genres": [], "decade": 1990|null, "moods": [], "category": "favorite"|"familiar"|"forgotten"|"discovery"|"wildcard", "category_label": "Established favorites",
  "explicit_content": true|false|null, "duration_ms": 200000|null, "source": "user_input"|"csv_import"|"musicbrainz"|"spotify_library", "source_label": "Explicit user input",
  "source_id": "…"|null, "created_at": "…",
  "state": { "liked": true, "loved": false, "excluded": false, "snoozed_until": "…"|null },
  "spotify_status": "matched"|"unresolved"|"review"|"unavailable", "artist_preference": "favorite"|"blocked"|null }
// selection (a saved mix)
{ "id": "<mix uuid>", "name": "My Supermix", "created_at": "…", "duration_ms": 0, "station_id": "…"|null,
  "tracks": [ <track> + { "category", "category_label", "reason", "relaxed": [], "duration_ms" } ] }
// station
{ "id", "name", "description", "preset": "supermix"|…|null, "favorite": false, "track_count": 150, "refresh_days": 7|null, "refresh_status": "manual"|"scheduled"|…, "next_refresh_at": "…"|null, "config": <preferences config> }
```
`artwork_url` is best effort (null when Spotify is not connected or the song has no recording). `spotify_uri` is null until the song has its exact recording. `state.liked` is what the web's thumb shows.

### GET /music/overview[?mix_id=]
```json
{ "connection": { "connected": true, "needs_reconnect": false, "liked_songs_allowed": true },
  "initialized": true,
  "counts": { "total": 240, "favorites": 228, "excluded": 4, "discovery": 8 },
  "preferences": { "config": { "distribution": { "favorite": 40, "familiar": 25, "forgotten": 15, "discovery": 15, "wildcard": 5 }, "track_count": 150, "artist_gap": 8,
      "variety": "balanced", "allow_explicit": false, "skip_disliked": true, "favorite_artists": [], "blocked_artists": [], "genres": [], "blocked_genres": [], "decades": [], "moods": [] },
    "options": { "labels": { "<config field>": "<web label>" }, "categories": [{ "id", "label" }], "variety": [{ "id", "label" }],
      "presets": [{ "label": "Balanced", "distribution": {…} }], "limits": { "track_count": {"min":1,"max":300}, "artist_gap": {"min":0,"max":30}, "percent": {"min":0,"max":100,"total":100}, "decade": {"min":1900,"max":2030,"max_items":14}, "names": {"max_items":100,"max_length":100} }, "note": "…" } },
  "stations": [ <station> ], "upcoming": <selection>|null,
  "history": [{ "id", "name", "created_at", "duration_ms" }] }
```
- `upcoming` is the newest saved selection (what the web previews under My Supermix), or the one named by `mix_id` (404 if not yours). `history` is the web's Selection history: the 10 newest, not Spotify listening history.
- `initialized` is true once the starter stations exist. `counts` use the same filters as the sections below.
- The web's "Discovery %" slider sets `distribution` to: favorite 50%, familiar 31.25%, forgotten 18.75% of the familiar share; discovery 75%, wildcard 25% of the discovery share.

### PATCH /music/preferences
Send only the `config` fields that changed (at least one). They are merged over the saved preferences, validated as a whole (percentages must total 100) and saved with the web's save, which also refreshes a live Supermix. Returns `{ "preferences": { "config", "options" }, "radio_status": "updated"|"inactive_or_busy"|"needs_attention" }`. Safe to retry. (The older `POST /music/preferences` replaces the whole config and does not refresh the lineup.)

### GET /music/candidates?section=favorites|excluded|discovery|all&page=1[&q=]
`{ "section", "page", "page_size": 50, "total", "has_more", "candidates": [ <candidate> ] }`, newest first, as the web's sections. `all` is the web's "Your independent collection"; `q` is its search box.

### PATCH /music/candidates/{id}
One of three bodies:
- Song details, any of `title, artist, album, genres, decade, moods, category, explicit_content, duration_ms`: the web's Edit song. Unsent details keep their value. **As on the web, any edit clears the Spotify match** (`spotify_uri` null, `spotify_status: "unresolved"`), so match again afterwards. 409 `duplicate` if it would equal another song.
- `{ "match": true }`: the web's Match Spotify / Refresh match. Saves the recording only when exactly one exact match exists.
- `{ "spotify_id": "<22 chars>" }`: the web's Choose recording. 400 `recording_mismatch` unless title and artist match exactly.

Returns `{ "candidate": <candidate>, "match": null | { "status": "matched"|"review"|"unavailable", "matches": [{ "spotify_id", "title", "artist", "album", "artwork_url", "spotify_uri", "duration_ms", "explicit" }] } }`. On `review`/`unavailable`, show `matches` and send the chosen `spotify_id`.

### PATCH /music/artists
`{ "id": "<candidate uuid>", "action": "block"|"prefer" }`: the web's "Never include this artist" / "More from this artist" for that song's artist. Returns `{ "saved": true, "artist": "…", "artist_preference": "blocked"|"favorite", "radio_status" }`. Safe to retry. To undo, remove the name with `PATCH /music/preferences` (as the web does in its form).

### POST /music/discovery/{id}/dismiss
`{id}` is a discovery song's `source_id` (MusicBrainz recording UUID). Body optional: `{ "restore": true }` undoes it. Returns `{ "saved": true, "dismissed": true|false }`. Dismissed recordings are not suggested again; a song already in the collection stays (exclude it with `POST /music/feedback`). Safe to retry.

### GET /music/search?q=[&type=track|artist|album]
`q` 2–200 characters. `{ "type", "results": [{ "id": "<spotify id>", "name", "artist": "A & B", "artists": ["A","B"], "url", "artwork": "https://…"|null }] }`: the web's Spotify catalog search.

### POST /music/candidates
`{ "title", "artist", "album"?, "genres"?, "decade"?, "moods"?, "category"? (default "familiar"), "explicit_content"?, "duration_ms"?, "spotify_id"? }`. Saved with the web's add (always as the owner's own entry). For a search result send `name` as `title`, **one** name from `artists` as `artist`, and its `id` as `spotify_id`. Returns `{ "added": 1|0, "candidate": <candidate>, "match_error": null|{ "code", "message" } }`.
- Same artist and title (ignoring case, accents and punctuation) is the same song: repeating returns `added: 0` and the existing song, unchanged. It is a 200, not a 409.
- `spotify_id` sets the exact recording through the web's Choose recording, only when the song has none yet. If it does not match exactly the song is still saved and `match_error` says why.

### POST /music/stations, PUT /music/stations/{id}, DELETE /music/stations/{id}
Body `{ "name" (1–100), "description"? (≤500), "config": <full preferences config>, "favorite"?, "refresh_days"?: 1–30|null }`. `config` is the whole station setup, as the web saves it (omitted config fields take the defaults). `POST` also takes optional `request_id` (a UUID the phone makes up): it becomes the station's ID, and repeating the same `request_id` returns the station already made (`created: false`) without changing it. Without it a repeated POST makes a second station.
- Returns `{ "station": <station> }` (`POST` adds `"created"`); `DELETE` returns `{ "deleted": true }`.
- `refresh_days` needs a station whose private Spotify playlist is published, else 409 `station_not_published`.
- 404 when the station is not yours.

### POST /music/initialize
No body. Creates the web's starter stations that do not exist yet; never overwrites. Returns `{ "created": true, "stations": [ <station> ] }`. Safe to retry.

### POST /music/radio/refresh
No body. The web's live-lineup refresh. `{ "status": "updated"|"inactive_or_busy"|"needs_attention", "upcoming": <selection>|null }`. `inactive_or_busy` (My Supermix is not live, or another update is running) is a 200, as on the web; `upcoming` is then the newest saved selection.

### POST /music/mix
`{ "station_id"?, "minutes"?: 1–600, "publish"?: false, "separate"?: false }`, body optional. Builds and saves a new selection as the web's Generate does. Returns `{ "upcoming": <selection>, "diagnostics": {…}, "playlist": null|{ "url", "tracks" }, "publish_error": null|{ "code", "message" } }`.
- Spotify is only written when `publish: true` (the web's Publish private playlist; `separate: true` is Save separate playlist). If publishing fails the selection is still saved and returned with `publish_error`; with `sync_uncertain` or `provider_uncertain`, check Spotify before publishing again (existing `POST /music/sync` with the selection's `id`).
- 409 `empty_pool` when nothing is eligible, 404 for a station that is not yours. Each call makes a new selection.

### GET /music/liked?offset=0
`{ "offset", "total", "skipped", "next_offset": 50|null, "tracks": [{ "id": "<spotify id>", "title", "artist", "album", "duration_ms", "explicit", "spotify_uri", "imported": true|false }] }`. One Spotify page of 50; `skipped` counts local or unplayable songs left out. `imported` means a song with the same artist and title is already in the collection.

### POST /music/liked/import
`{ "ids": ["<spotify id>", …] (1–50), "offset": <the page's offset, default 0> }`. The page is re-read from Spotify, so the IDs must be on that page (409 `library_changed` otherwise: reload and reselect). Returns `{ "imported": n, "preserved": n }`; `preserved` songs already existed and keep their category, exclusion and snooze. Safe to retry.

### Not exposed
- Connecting, reconnecting and disconnecting Spotify: web only (browser sign-in with Spotify).
- The independent collection's CSV/JSON import and export: web only.
- MusicBrainz search and "Add to discovery pool": web only. Discovery songs found automatically still appear in the `discovery` section.
- The Spotify player token for in-browser playback: web only.
