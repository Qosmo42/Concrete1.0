# MickeyRadio Home Worker API v1

Production base URL: **https://mickeyradio.com/api/public/ai-worker/v1**

Stable production alias: `https://project--aad08a55-0dba-46f4-9812-617e4e1109d9.lovable.app/api/public/ai-worker/v1`

Preview/testing base URL: `https://project--aad08a55-0dba-46f4-9812-617e4e1109d9-dev.lovable.app/api/public/ai-worker/v1`

Production requires publishing this version. This is a home-PC audio job API, not the planned external listening/media API.

## Authentication and transport

Create a token in **Settings → Home worker**. Tokens start `rmw_`, are shown once, and only their SHA-256 hashes are stored. Save the token securely on Relay Worker. Replacement or Revoke invalidates the old token immediately; it never grants access to another account's scripts, jobs, or recordings.

Every endpoint, **including the signed PUT upload**, requires `Authorization: Bearer <token>`. JSON requests use `Content-Type: application/json` and include `version: "v1"`. JSON responses also include `version: "v1"` and are not cached. The PUT body is the sole exception: raw MP3 bytes, not JSON or multipart.

Bounds: 1–10 jobs/items per request; JSON at most 64 KiB; MP3 between 1 KiB (1,024 bytes) and 25 MiB (26,214,400 bytes). Invalid envelopes return 400, missing/revoked tokens 401, invalid upload signatures 403, stale uploads 409, excessive bodies 413, wrong content types 415, and temporary service failures 503. Errors have `{ version: "v1", ok: false, error: string }`. Never log tokens, lease tokens, signed URLs, or private scripts.

## Job lifecycle

`queued → leased → done`, or `leased → queued` for a retry/release, or `leased → failed` when terminal.

- `now`: 2-minute lease; deadline 15 minutes after claim. Use the fast/GPU lane.
- `preload`: 5-minute lease; deadline 3 hours after claim. Use the background lane.
- Upload expires at the deadline plus 30 minutes. Renew before the lease expires. A renewed lease never extends the original deadline.
- Claim selects only requested priorities: `now` first, then oldest creation time within each priority. Claims are atomic; concurrent requests cannot receive the same active attempt.
- Play now upgrades an existing preload job rather than creating a duplicate. If it was already leased, that old attempt becomes stale and the same job is requeued as now, for the fast lane.
- Failed/expired attempts get up to **three retries after the first attempt**. The fourth failure is terminal. `retryable: false` is immediately terminal. Release does not count as a failure. Each new claim gets a fresh attempt ID, lease token, upload path, and deadline.
- Expiration/revocation is reconciled when the worker polls or the signed-in app refreshes; no scheduled polling runs in Cloud.

## POST /heartbeat

Request: `{ version: "v1", model: "kokoro", app_version: string }`

Response: `{ version: "v1", ok: true, paused: boolean, now_waiting: integer, preload_waiting: integer, next_poll_seconds: integer }`

App version is 1–100 characters. Counts cover queued jobs in this token's account. Paused stops new claims, not renewals, uploads, or completion of existing attempts.

## POST /claim

Request: `{ version: "v1", max: integer, kinds: ["tts"], priorities: ["now"] | ["preload"] | ["now", "preload"] }`

Response: `{ version: "v1", jobs: Job[], next_poll_seconds: integer }`

Each Job contains:

```text
job_id: UUID
attempt_id: UUID
kind: "tts"
priority: "now" | "preload"
episode_id: UUID
title: string
created_at: ISO-8601 UTC timestamp
lease_token: string (secret; send back unchanged)
input:
  voice: "af_heart"
  speed: 1.0
  segments: [{ text: string, pause_after_ms: integer }]
  format: "mp3"
  bitrate_kbps: 64
upload:
  url: absolute signed PUT URL
  method: "PUT"
  storage_path: exact private object path
  content_type: "audio/mpeg"
  expires_at: ISO-8601 UTC timestamp
lease_expires_at: ISO-8601 UTC timestamp
deadline_at: ISO-8601 UTC timestamp
```

Segments contain plain spoken text; markdown and bracketed stage directions are removed. Section breaks have a 600 ms pause, with no final pause. Brain Gym's spoken “Take a moment.” cue ends a segment with a 3,000 ms thinking pause before its answer, including inside drive recordings. Narrate segments in order, insert each segment's `pause_after_ms` as actual silence (do not replace it with a fixed gap), and combine into one MP3. The speed is narration speed, independent of the listener's playback preference. Existing MP3s keep their original timing until remade.

Poll the fast lane separately with `["now"]` every few seconds, and the slow lane with `["preload"]`. Follow `next_poll_seconds` as the minimum idle delay (normally 3 seconds with work, 10 when empty, 30 when paused); the slow lane may poll less often. An empty jobs list is normal.

## POST /renew

Request: `{ version: "v1", leases: [{ job_id: UUID, lease_token: string }] }`

Response: `{ version: "v1", results: [{ job_id: UUID, renewed: boolean, reason: "renewed" | "stale", lease_expires_at: timestamp | null }] }`

Each successful renewal extends from the server's current time by 2 or 5 minutes, according to current priority, capped by deadline. Expired, released, replaced, completed, or revoked attempts are stale and cannot be revived. Stop processing that attempt if renewal fails. Renew long preload work periodically, not just at upload.

## POST /release

Request: `{ version: "v1", leases: [{ job_id: UUID, lease_token: string }] }`

Response: `{ version: "v1", results: [{ job_id: UUID, status: "ok" | "stale" }] }`

Release returns a live attempt to the queue, preserving its priority and original ordering. Its old lease becomes unusable. Use this when a lane shuts down cleanly or cannot take the work.

## PUT signed upload URL

Send the MP3 to the **exact** `upload.url` from claim, with the worker Authorization header and `Content-Type: audio/mpeg`. Do not construct a storage URL or send storage credentials. This signed, account- and attempt-bound endpoint streams into the private Cloud bucket without buffering the entire recording. Its signature lasts until the deadline plus 30 minutes, but a superseded/released attempt is rejected sooner. Completion still requires a live lease and must occur before deadline.

Response: `{ version: "v1", ok: true, storage_path: string, bytes: integer, duplicate?: true }`

Upload paths are immutable per attempt. Repeating a successful PUT returns the existing object's size and does not replace it. If the response was lost, retry the same PUT while the attempt is current. Then use that exact storage path in complete.

## POST /complete

Request: `{ version: "v1", items: [{ job_id: UUID, lease_token: string, idempotency_key: string, storage_path: string, duration_seconds: number, bytes: integer, voice: "af_heart" }] }`

Response: `{ version: "v1", results: [{ job_id: UUID | null, status: "ok" | "duplicate" | "stale" | "invalid" }] }`

Use the actual MP3 duration (positive, no more than 86,400 seconds) and uploaded byte count. The server verifies that the exact attempt's file exists, is audio/mpeg, is at least 1 KiB, and matches the byte count before attaching it to the episode. Duration is rounded up for the episode's queue budget. Voice must match the claimed default. It does not re-encode or independently measure MP3 duration; Relay Worker must measure it accurately.

- `ok`: attached atomically and marked ready.
- `duplicate`: this same job, lease, action, and idempotency key was already accepted; nothing changes.
- `stale`: the lease/job is no longer current or does not belong to this account.
- `invalid`: invalid item, wrong path, missing/undersized file, bad measurements, or idempotency-key conflict. Fix before resending; no recording was attached.

Idempotency keys are 1–128 characters and unique per account. Generate a UUID per completion/failure event; persist it locally until acknowledged. Retry a lost response with **the same key**, including after the job is done. Never reuse a key across different jobs/actions. Invalid items do not prevent other valid items in the batch from being processed. If the batch returns 503, earlier items may have succeeded: resend with the same keys.

## POST /fail

Request: `{ version: "v1", items: [{ job_id: UUID, lease_token: string, idempotency_key: string, error: string, retryable: boolean }] }`

Response: `{ version: "v1", results: [{ job_id: UUID | null, status: "ok" | "duplicate" | "stale" | "invalid" }] }`

Error is 1–1,000 characters and is shown privately on the failed episode. Do not include credentials or unrelated personal content. Retryable failures return to the queue until three retries have been consumed; non-retryable failures stop immediately. Duplicate reports do not consume another retry. Late failure reports cannot overwrite a completed episode.

## App behavior and worker responsibilities

Finalizing a script queues preload audio. Upcoming queue slots with final original scripts are also preloaded automatically; Settings defaults to three and allows 0–10. Existing samples/publisher recordings are not sent to Kokoro. Remake audio queues a new preload generation while retaining the previous recording until the new one succeeds.

Play now queues or upgrades missing audio, shows Making audio…, and auto-plays the attached file if the browser allows it. Cancel auto-play cancels that listening intent, not the worker job. Navigation preserves the player and pending listening intent; reloading does not force automatic playback. Episodes show waiting, making, ready, or failed. Unclaimed now jobs warn after two minutes; preload jobs warn after twelve hours. No cloud TTS fallback exists.

Relay Worker is responsible for local Kokoro installation, GPU/background lane scheduling, renewing leases, segment rendering, pauses, MP3 encoding, measuring duration, uploads, and durable result retries. This app does not install or run software on your PC. Script research/writing automation is a separate feature; existing script-entry and source-draft flows remain available.
