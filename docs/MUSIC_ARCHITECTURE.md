# My Supermix: architecture and verification

## Status
This is a real backend-backed first music release, not completion of every item in the original brief. It includes explicit collection/preferences, configurable weighted mixes, repetition safeguards, whole-song duration selection, custom/preset stations, reversible feedback, CSV/JSON imports, independent exports, MusicBrainz catalog discovery, private Spotify playlist synchronization, Connect controls, optional browser SDK, persistent mini-player, opt-in station refresh, and shared native APIs.

Spotify account consent and live catalog/playback/private-playlist operations have **not** been tested. The test-session helper produces an email-verified session that does not satisfy the existing Google OAuth AMR requirement; the gate was preserved. UI checks use fully intercepted development fixtures. MusicBrainz real requests returned busy responses, so successful live metadata retrieval remains unverified. No mock success is rendered for real provider calls.

Not complete: automated related-artist/wildcard discovery, Last.fm/ListenBrainz/Discogs, AI discovery (intentionally unused), playlist choice onboarding, artist autocomplete, comprehensive persisted endpoint capability probes/usage metrics, bulk collection edits, arbitrary older mix-history paging, and preference-suggestion UX. Liked Songs review/import is available as described below. The provided example artists/genres are placeholders in input hints only, not seeded personal favorites.

## Modules
- `music.ts`: client-safe validation, presets, normalization, selection constraints, category weighting and diagnostics.
- `music.server.ts`: caller-scoped collection reads, atomic mix persistence, selection, Spotify playlist mapping/sync, playback commands, bounded scheduled refresh and discovery filtering.
- `music-spotify.server.ts`: PKCE initiation/callback/completion, credential encryption, renewal lock, Spotify requests, strict catalog matching, disconnect and artwork URL filtering.
- `music-metadata.server.ts`: fixed-host MusicBrainz queries and bounded DTO validation.
- `music.functions.ts`: existing `requireRadioOwner` authenticated RPC; privileged credential work follows server-verified ownership.
- `music-listener.server.ts`: existing revocable listener-device authentication and the same shared music services.
- `MusicProvider`: mounted once inside root RadioProvider; browser SDK token exists only transiently in SDK memory, never browser storage.
- `music-playback-coordination.ts`: effect-registered browser stop callback; no account/credential data.

## Cloud schema
Every music table uses RLS. Explicitly revoke inherited grants: anon has none. Only service role can access `music_connections`/`music_oauth_flows`; credentials are ciphertext, not plaintext.

| Table | Purpose |
| --- | --- |
| music_connections | owner key, encrypted tokens, expiry/scopes/provider identity, refresh lock/error |
| music_oauth_flows | hash-only state, encrypted verifier/code, owner/opener binding, expiry and atomic consumption |
| music_preferences | independently edited configuration and exclusions |
| music_candidates | normalized independent song metadata/preferences and separately named Spotify resolution metadata |
| music_stations | owner stations/configuration/favorites and opt-in refresh state |
| music_mixes | bounded generated track JSON, source-labelled durations, composition/exclusion diagnostics |
| music_feedback | explicit song preference edits; skip never changes liking |
| music_playlist_mappings | only playlists created by this app, sync state, station/mix mapping |
| music_discovery_decisions | persistent independently sourced discovery dismissals |

`music_apply_feedback` atomically changes preference state and appends explicit feedback. `music_save_mix` delegates to `music_store_mix`, validating owner/station/candidate ownership, current exclusion/snooze state and updating app-generated selection records in the same transaction. `music_claim_refresh` locks one due station. `music_disconnect` clears credentials, authorizations, mappings and provider-sourced resolution/durations including duration metadata embedded in mixes, leaving independent preferences/selection identity intact. These are app tables, not alterations to managed auth or storage.

## Authorization
Spotify is a connected playback provider, not MickeyRadio sign-in. The existing Google-only single owner remains the application identity. No new auth doors, roles or visitor access were added.

Spotify Authorization Code with PKCE uses the public Client ID supplied by the owner. No Spotify Client Secret is required by this chosen flow. A 64-character `MUSIC_TOKEN_ENCRYPTION_KEY` was generated securely by Lovable; SHA-256 derives its AES-256-GCM key. Authenticated encryption binds owner ID and credential purpose. Refresh values, verifier and returned code never leave server storage. OAuth state is a random single-use capability hashed in Cloud; callback verifies that pending state before any update. Completion requires the authenticated original owner and claims it once before exchanging. Uncertain token exchanges require a new consent rather than blind repeats.

Canonical registered callback: `https://mickeyradio.com/api/public/spotify/callback`. Publish before completing consent, because the canonical domain serves the published version. Popup returns only a state/completion signal to the recorded allowlisted opener; completion runs in the opener's authenticated RPC. Callback HTML uses no-referrer/no-store and a nonce CSP.

## Selection
Balanced defaults: 40/25/15/15/5; track count 150; artist separation eight intervening tracks. Category-deficit weighting is normalized by pool category size. Love/explicit favorite artist choices increase weight, while prior application selections lower it. Genre/decade diversity changes relative weights; it is not Spotify audio analysis. Forgotten favorites use explicit prior favorites and our own mix selection dates. Randomness is injectable for tests. No duplicate normalized songs. Exclusions, collaborators, snooze and explicit-content rules are never relaxed. Missing/unknown explicit information is excluded when explicit songs are off. Only album adjacency and artist spacing can relax for small pools. Category distributions with zero weight never supply fallback songs. Duration mixes use whole recorded durations and allow at most 30 seconds over target, never trim audio.

Pool processing is bounded to 1,000 least-used candidates per generation; candidate display is 50 per page. Diagnostics show achieved counts and shortfall, not guaranteed proportions. Export pages contain 200 independent rows and never Spotify identifiers. JSON import processes at most 300 candidates; existing normalized rows are preserved rather than overwriting feedback.

## Spotify operations
Liked Songs review/import uses `GET /me/tracks` and the read-only `user-library-read` scope. Existing connections must reconnect to grant it; verified existing owner scopes lack this permission. No page is fetched until Review is clicked. Review shows at most 50 tracks; only checked IDs are imported after a fresh owner-page read. Local, missing and unavailable tracks are skipped; changed-page IDs fail closed. Normalized duplicate inserts preserve all existing feedback, exclusions, snoozes and recordings, and report actual inserts rather than requested counts. New rows use `spotify_library` provenance with separate Spotify duration/explicit metadata. They are excluded from independent exports and deleted, including saved-mix references, on disconnect. This never changes Spotify's library or the spoken queue, and does not read listening history or invoke AI. Live importing remains unverified until the owner grants the new scope. Current endpoint reference: https://developer.spotify.com/documentation/web-api/reference/get-users-saved-tracks.

Current endpoints: `/me/playlists`, `/playlists/{id}/items`, `/search` (limit 10), `/tracks/{id}`, `/me/player`, `/me/player/devices`, play/pause/seek/next/previous/transfer. No recommendations, related-artists, audio-analysis/features or popularity ranking. Private create always sends `public:false` and `collaborative:false`. Items replace/append in batches of 100. Only stored mappings are modified; existing mapping ownership is rechecked. Sync claims before external mutations. A timeout/unconfirmed failure leaves `uncertain`, preventing automatic replay. Human reconciliation UX is still limited to checking Spotify and explicitly saving a separate playlist; do not reset locks or infer success.

Publishing/playing rechecks current candidates and global exclusions, plus current station configuration. Every song must have a confirmed match within seven days. Ambiguous same-title versions require owner review; mismatched artist/title versions are rejected. Mixes over 100 songs require a published private playlist so playback uses its entire context rather than silently truncating. User skip changes provider playback, never a dislike.

Browser SDK is user-initiated and subject to Premium, EME/iframe/autoplay capabilities. Connect/native Spotify is the fallback. Progress is a current snapshot refreshed every 10 seconds only in active music mode, not word-perfect local playback timing. No Spotify audio is downloaded, cached, synthesized or mixed with spoken content. A confirmed pause gates spoken playback; Spotify commands started externally on another device are not controlled by this app's mode state.

## Refresh
Automatic refresh is disabled by default. Enabling requires a saved station and a mapped ready private playlist. Daily/three-day/weekly intervals are explicit. The existing authenticated hourly readiness callback claims at most one due station and does bounded generation/sync. Missing resolution/outages stop the station with `needs_attention` and clear next refresh until an explicit settings save. No additional polling schedule or Cloud AI batch was installed. First deployed scheduled run remains unverified.

## Policies and licensing
Official sources reviewed December 8, 2026:
- https://developer.spotify.com/policy
- https://developer.spotify.com/terms
- https://developer.spotify.com/documentation/web-api/tutorials/february-2026-migration-guide
- https://developer.spotify.com/documentation/web-api/references/changes/march-2026
- https://developer.spotify.com/documentation/web-api/concepts/quota-modes
- https://developer.spotify.com/documentation/web-api/tutorials/code-pkce-flow
- https://developer.spotify.com/documentation/web-api/reference/reorder-or-replace-playlists-items
- https://developer.spotify.com/documentation/web-playback-sdk
- https://musicbrainz.org/doc/MusicBrainz_API
- https://musicbrainz.org/doc/About/Data_License

Development Mode owner Premium/allowlist/access restrictions apply; permission grants do not establish actual API capabilities. Do not infer profiles from Spotify content, send Spotify content to AI, download audio, interleave/narrate it or auto-export provider metadata. Provenance isolation is an engineering safeguard, not a legal certification. Independently sourced recommendation/catalog resolution and explicit feedback must continue to be checked against provider terms; unresolved interpretations require provider permission, not a workaround. MusicBrainz imports use only core identity/title/artist/release-date/length metadata, with app-identifying User-Agent and no tags/artwork/listening metrics. Other providers remain unconfigured and are not called.

## Verification
- Full suite: 378 passed; 18 pre-existing optional integration tests skipped.
- New tests: music selection, credentials bound to owner/purpose, origin/artwork restrictions, snooze defaults, no truncation of 150-song playback, owner-gated route matching.
- Fixture desktop/mobile: Music navigation, truthful empty state, add song, explicit exclusion, edit panel, JSON download, settings, no horizontal overflow, no manual spoken-queue writes.
- Actual public callback invalid state: 400.
- Actual Cloud schema/privileges inspected: RLS on and service-only credential access.
- Real Spotify consent/playback/private playlist mutation and real owner Music RPC: unverified pending the owner's Google session and Spotify consent.

Liked Songs verification: 11 added tests cover scope/bounded reads, explicit ID-only import, retry/duplicate/exclusion preservation, changed-page rejection, unavailable tracks, export exclusion and provenance-preserving edits. Desktop/mobile intercepted fixtures exercise review, selection, submission, clear, paging boundaries and reconnect guidance. The owner connection exists but lacks user-library-read, so no live library import was attempted.

Live Supermix: Play generates from confirmed recordings, delivers to the owner station playlist automatically and activates one live lineup. Feedback/preference saves bump a revision; a claimed rebuild keeps the current song first and replaces only playlist contents. Near the end of the lineup the root player requests one refill per tail song. Dislikes skip the current song only within the active playlist (default on, owner confirmed). Uncertain Spotify outcomes stay blocked. Verified by unit tests and intercepted fixtures only.
