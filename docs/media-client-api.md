# MickeyRadio external media client API

## Status
This milestone provides a working web player, shared station registry, private library, Cloud authentication, playback persistence, and home-PC script narration. The versioned **audio worker API** is documented in worker-api.md; **no external versioned listening/media API is exposed yet.** Do not build an Android listening client against internal RPC endpoints or embed provider credentials.

## Current data contract
- `stations`: stable text IDs, names, descriptions, accents, display order.
- `episodes`: owner UUID, station ID, title, description, actual audio duration, transcript, private audio object path or publisher audio URL, publisher/source metadata, stable source GUID, artwork URL, privacy classification, sample flag.
- `profiles`: display name, theme, playback speed, interests, preferred drive duration.
- `playback_progress`: owner UUID, stable episode ID, position in seconds, completion, last update.
- `listening_states`: owner UUID, current episode ID, ordered queue IDs.
- `saved_episodes`: owner UUID and episode ID.
- `generation_jobs`: owner UUID, station ID, title, script, status, output episode ID, safe failure explanation.
- `audio_jobs`: owner-scoped home-worker priority, attempts, leases, deadlines, retries and audio results; worker token/lease hashes are server-only.

Public development samples have stable `sample-*` IDs and CDN audio. Private episodes use UUIDs and owner-scoped Cloud storage. Home-worker MP3 duration is measured by Relay Worker and supplied at completion; older WAV durations were measured server-side. Web playback obtains one-hour signed URLs. Playback reuses saved audio; Play now queues missing audio, and Remake explicitly requests a new recording. Real podcasts stream directly from publisher enclosure URLs; the initial allowlisted Planet Money feed imports three recent episodes and deduplicates by owner and source GUID.

## Planned v1 endpoints — not implemented
- `GET /api/public/v1/config`
- `GET /api/public/v1/browse` and `GET /api/public/v1/stations`
- `GET /api/public/v1/episodes` and `GET /api/public/v1/episodes/:id`
- `GET /api/public/v1/episodes/:id/playback-url`
- `POST /api/public/v1/playlists/drive`
- `GET /api/public/v1/queue` and `PUT /api/public/v1/queue`
- `PUT /api/public/v1/playback-progress`
- `POST /api/public/v1/bookmarks`
- `GET /api/public/v1/jobs/:id`

External user-scoped access must use managed delegated OAuth, including consent, issuer discovery, asymmetric signature verification and owner-level permissions. No copied browser session tokens or API keys representing a user. Configure OAuth and implement consent before exposing any endpoint.

Browse items must include stable ID, title, subtitle, artwork, browsable/playable flags, child reference, duration, progress, content type, and supported actions. The native app must not hardcode stations. Audio URL refresh, range seeking, pagination and error semantics must be tested before native handoff.

## Playback synchronization
The web player saves progress every approximately 15 playback seconds and at pause, completion, episode switch and queue changes. It restores the active queue and paused playback on reload. No automatic resume is forced by page load. Concurrent-device conflict resolution is not implemented.

## Known limitations
- No external OAuth media API, private RSS, offline downloads, Android Auto, or native client yet.
- Signed URL refresh for playback more than one hour after library load requires refreshing the library.
- Home-PC narration uses durable job claims, retries and expiry reconciliation; actual PC setup/Kokoro rendering is managed outside this app, and there is no cloud narration fallback.
- Script-to-speech does not perform research, validate factual claims, ingest personal data, or generate a script automatically.
