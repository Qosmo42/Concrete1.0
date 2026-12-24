# Android / Android Auto music handoff

Do not implement native music yet. This document describes the shared backend contract already added; the original spoken listener APIs remain unchanged.

## Authentication and identity
Use the linked device's existing `Authorization: Bearer rml_…` credential on every request. Never reuse worker tokens, embed Spotify secrets, or send a user ID. Server `authenticateListener` resolves and scopes all operations to the linked owner. OAuth connection is completed on the web using the owner's Google login; native cannot connect Spotify through a worker endpoint. Native may need its own Spotify App Remote consent later, separate from this shared connection.

Base: `https://mickeyradio.com/api/public/listener/v1/music/` (requires publishing this version first).

## Endpoints
| Method | Path suffix | Body / query | Data |
|---|---|---|---|
| GET | status | none | connected, scopes, expiry/refresh status (no credentials) |
| GET | stations | none | owner stations/config/favorite/refresh status |
| GET | favorites | page (1-based) | explicit favorite candidates/total |
| GET | exclusions | page (1-based) | excluded/snoozed candidates/total |
| GET | preferences | none | independent configuration |
| POST | preferences | complete configuration | saved |
| POST | generate | station_id optional; minutes optional (1–600) | stable mix ID, tracks, duration and diagnostics |
| GET | mixes | optional mix_id UUID | 10 newest summaries and selected mix |
| POST | feedback | id candidate UUID; action up/down/love/exclude/restore/familiar/discovery/skip; days optional | saved |
| POST | snooze | id candidate UUID; days 1–365, default 30 | saved |
| GET | discovery | q, 2–200 characters | independent MusicBrainz recordings excluding dismissed suggestions |
| POST | resolve | id candidate UUID | match status, candidate Spotify matches |
| GET | playback | none | current playback snapshot and devices |
| GET | destinations | none | current playback snapshot and devices |
| POST | playback | command play/pause/next/previous/seek/transfer; optional mix_id/device_id/position_ms | ok |
| POST | sync | mix_id; separate false by default | private playlist_id/url/track count |

Success: `{"ok":true,"data":{...}}`. Error: `{"ok":false,"error":{"code":"not_connected","message":"Connect Spotify first."}}`.

401 unauthorized/reconnect required: relink device or reconnect Spotify as appropriate; inspect code, not just status. 400 invalid input: do not retry. 403 capability unavailable: display the limitation. 409 not connected/changed preferences/unresolved tracks/publish first/sync uncertain: show the corrective action. 429 Spotify limit: wait and ask user to retry, never loop. 503 uncertain provider/save failure: do not blindly repeat playlist creation; inspect Spotify first. No token values are returned by native APIs.

Example generation:
```http
POST /api/public/listener/v1/music/generate
Authorization: Bearer <existing-linked-device-token>
Content-Type: application/json

{"minutes":20}
```
Example explicit preference edit:
```json
{"id":"<candidate-uuid-from-generated-mix>","action":"snooze","days":30}
```

## Playback
Spotify remains music delivery. Start by handing published private playlist URLs to Spotify: this enables Spotify's desktop/watch/car interfaces without duplicating its audio transport. Spotify App Remote SDK is optional later; verify then-current native/platform requirements first. The browser Web Playback SDK is not reusable in Android. Backend Connect commands target Spotify devices, not the existing local spoken audio player.

Publish mixes over 100 songs before starting playback so the whole playlist is delivered. No silent fallback to only the first 100. Never copy Spotify audio into the spoken downloader/offline store. Spotify handles its own permitted offline music; when disconnected show cached independent station/mix names only if native adds secure storage deliberately, and clearly distinguish unavailable playback.

Music and spoken programming are manual independent modes. Pause local narration before Spotify play. Before resuming spoken audio, obtain Spotify pause confirmation; do not overlap music/narration or synthesize voiceover. Do not add music candidates to the spoken queue. Existing spoken handoff source milliseconds, queue ordering, clips, speeds and downloads remain unchanged. Music is not affected by the spoken podcast-speed preference. Music feedback refers to the independent candidate ID, not an arbitrary Spotify track ID.

Use backend Spotify playback snapshots for current device/state; do not send inferred listening history or skips into the preference engine. Refresh only when visible/active and handle null current items, unavailable devices and restricted devices. A single skip changes playback only.

## Android Auto sequence
1. Read owner station list dynamically; favorites filter on returned favorite flag.
2. Generate or load a music-only mix with stable IDs and reasons.
3. Explicitly publish/open Spotify playlist; preserve manual spoken queue.
4. Add explicit thumbs/exclude/snooze controls only where allowed by the car UI.
5. Add native Spotify App Remote only after verifying current Spotify terms and Android SDK support.
6. Test disconnection, expired consent, permission denial, provider quota, offline handoff and non-overlap on the owner's actual devices.

Android Auto must use Google's supported media categories/templates and driver-distraction rules. Existing Spotify Android Auto may be the correct playback surface; do not try to bypass supported browsing/control limits. No native source files were modified in this web release.

## Known gaps and testing
Native endpoints are implemented but not exercised on a physical device. Spotify connection/playback/private playlists are not live-verified yet. Independent recommendations are MusicBrainz manual exploration only, not automatic related-artist enrichment. Capability/usage metrics are not exhaustive. Whole-playlist playback behavior is covered with provider mocks, not actual Spotify. Consult `docs/MUSIC_ARCHITECTURE.md` for full boundaries, schema, services and current verification.
