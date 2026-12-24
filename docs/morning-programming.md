# Automatic morning programming

Every day starts source preparation around **4 a.m. America/New_York**, with a bounded follow-up at **4:15 a.m.**. Managed callback delivery may be spread by about 30 seconds. A single managed schedule (`0,15 8,9 * * *`, UTC) covers both Eastern daylight-saving offsets; the route skips the wrong UTC hour before touching Cloud or sources. This means four inexpensive callbacks per day, but only two enter preparation.

The callback at `/api/public/jobs/morning-programming` requires the generated managed-cron authentication helper and an empty JSON object. It never accepts an owner ID. After authentication, it resolves the existing singleton `source_owner`, claims one durable lease per owner/day/source, and handles only Calendar, Marietta weather, and one technology headline. It preserves the existing Calendar exclusions and exact-match MickeyNotes guest context. Sources run in three bounded tasks; completed items are skipped, and at most three claims per source/day are allowed. Only final scripts lacking audio are enqueued to Relay Worker, as preload jobs, through the existing owner-scoped internal enqueue function. There is no cloud narration fallback.

Published Workers acknowledge promptly and keep the bounded batch alive with the documented `cloudflare:workers` waitUntil builtin. Its background lifetime is limited by the hosting runtime; a terminated source lease becomes recoverable at the 4:15 follow-up. Development awaits the batch when the Workers builtin is unavailable. No unbounded timers, polling cron, self-invocation chain, or credential forwarding is added.

## Saved playlists and readiness

- `morning_programs`: private owner/day Daily Mix IDs, separate drive IDs, actual available listening time, and the saved playback speed.
- `morning_source_jobs`: owner/day/source completion, bounded attempts and leases.
- Calendar leads, weather follows, then the capped news briefing.
- The drive targets **up to 20 minutes** at the saved playback speed. It uses prepared briefings first, then existing playable owner episodes; publisher podcasts must already be manually queued. Samples and new/archived podcasts never enter it. Nothing generates filler to reach an artificial duration.
- Actual audio durations determine the budget. A source completion or audio-duration/availability update refreshes the saved drive in Cloud; it does not wait for an open browser or create recurring readiness checks.
- Morning preparation runs quietly: the former preparations panel is removed. Prepared content stays in the library/stations, not the manual queue. Building a Daily Mix or drive does not add entries, change the current item or start playback; only explicit Add controls change queue membership. A chosen item's Play control can start it without adding it to the queue. Drive selection does not change either saved speed.
- The home PC must be online to render narration. Starting preparation at 4 a.m. is not a promise that all audio is completed at 4 a.m.

Only the verified owner can read the two new tables or the status function. Browser roles cannot write the preparation tables or execute the scheduled claim/finish/refresh functions. Scheduled callbacks return no private content.

## Verification

Timing tests cover Eastern winter/summer offsets and both DST change days; tests cover no work outside the window, pinned-owner isolation, bounded claims, duplicate skipping, source failures, and service-only preload enqueueing. Live Cloud fixtures verified concurrent single-flight claims, invalid-owner rejection, source-order IDs, the real 1×/1.5× 20-minute budget, and audio-change refresh; fixtures were removed. Browser fixtures exercised pending/ready controls, no auto-play/current-queue changes, prepared drive playback, navigation and mobile layout. Real anonymous/non-Google status reads and unauthenticated callback requests were denied; an authenticated off-window callback skipped work. The runtime checker confirmed dynamic import of cloudflare:workers and successful waitUntil background completion.

The managed schedule is active. **Publish MickeyRadio to deploy its new callback before the next scheduled morning.** A real production 4 a.m. run, Relay Worker completion and owner-session playback of the scheduled playlists remain to be observed after publication; sandbox sessions do not satisfy the confirmed Google-only owner gate.
