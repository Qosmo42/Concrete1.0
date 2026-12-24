# MickeyRadio current work

## Android full native listener API
- [x] Queue save (order only, stale-save 409), mark listened, recently listened.
- [x] Bookmarks, episode search and views, remake audio.
- [x] Clip list/edit/delete and podcast inbox, curation and subscriptions through the helpers the web uses.
- [x] Documented in docs/android-listener-api.md; unit tests, rollback-only live Cloud checks and running-endpoint 401 checks passed.
- [ ] Real device use needs publishing and the owner's linked phone; live feed subscription from the phone is unverified.

## Android Home, stations and Chapter Walk API
- [x] Home readiness, Daily Mix build, station preparation with status, feedback, remake and Chapter Walk reads/start/import through the web's helpers.
- [x] Documented in docs/android-listener-api.md, including what was not exposed (feedback reason, remake instructions).
- [x] Unit tests for owner isolation, validation, 401, 409 and status rules; every new route answers 401 without a credential.
- [ ] Real device use needs publishing and the owner's linked phone; no real edition, mix or Chapter Walk import was started through the new routes.

## Spotify upcoming-song contract
- [x] Add actual first-three Spotify queue songs and pass-through shuffle status to shared Android/web playback.
- [x] Disable shuffle best-effort before radio starts or transfers, without changing ordinary playback commands.
- [x] Document Android response fields and fallbacks.
- [x] All 89 music tests passed; build checks passed and the running playback endpoint rejects anonymous access.
- [ ] Real Spotify and Android Auto checks require publication and the owner's device.

## Interrupted Technology Watch preparation
- [x] Allow explicit retry of expired, interrupted missing-script preparation without automatic replay or overlapping claims.
- [x] Recover today's Technology Watch: script saved and home-worker recording leased.
- [x] Recovery tests: 19 passed, including real Cloud claims, preserved saved episodes and anonymous denial; app checks passed.
- [ ] Owner browser retry/audition awaits Google OAuth; sandbox session reaches sign-in, not the private station page.

## My Supermix — first functional release
- [x] Owner Client ID configured; PKCE callback, encrypted server-only credentials and single-use OAuth completion.
- [x] Private independent collection/preferences, reversible song/artist feedback, exclusions/snooze, imports/export, strict recording resolution.
- [x] Weighted configurable Supermix, repeat/artist protection, duration mixes, saved diagnostics and history.
- [x] Preset/custom stations, manual private playlist publish/restore, Spotify Connect and optional root browser player.
- [x] Opt-in bounded refresh using the existing hourly callback; stopped failures are visible.
- [x] MusicBrainz manual discovery and persistent dismissal; no optional provider or AI calls.
- [x] Shared listener music APIs and ANDROID_MUSIC_INTEGRATION.md; no native source changes.
- [x] Tests: 367 passed, 18 optional existing tests skipped; fixture desktop/mobile interactions and JSON export passed; actual callback rejects invalid state; actual Cloud grants/RLS inspected.
- [ ] Owner must publish this version and complete Spotify consent on the canonical callback; real Spotify endpoint capabilities, private playlist playback and first scheduled refresh remain unverified.
- [ ] Real owner Music UI checks require Google OAuth AMR; the sandbox helper's email-verified session is rejected by the unchanged owner gate.
- [ ] MusicBrainz successful live retrieval awaits provider recovery (real requests returned busy).
- [ ] Advanced automatic related-artist/wildcard discovery and Last.fm/ListenBrainz/Discogs require provider setup/licensing confirmation; optional AI discovery remains off.
- [ ] Playlist selection onboarding and artist autocomplete require live consent/capability checks; exhaustive capability/usage diagnostics and bulk editing remain outside this first release.

## App-wide improvement
- [x] Shared bounded morning/hourly preparation of saved drive lengths, truthful status, no queue changes.
- [x] Listen now combines prepared drives, Chapter Walk continuation, manual queue and fresh stations.
- [x] Station writing uses earlier actual editions, learning cycles and private feedback.
- [x] More/Less and difficulty feedback plus immutable content remakes.
- [x] Editorial screening, single-flight Cloud claims, bounded safe retries and preserved uncertain outcomes.
- [x] Purpose-written single-recording drives; no publisher/Chapter Walk narration or recursive drive inputs.
- [x] Final post-refinement tests: 344 passed, 18 optional integration checks skipped; desktop/mobile fixture interactions and real Cloud claim/privacy checks passed.
- [x] Change set prepared for commit.

## Waiting on owner
- [x] Owner confirmed 20 minutes as the only automatic daily drive length.
- [ ] Publish and listen to newly generated full programs; real owner audio quality and the first scheduled run of this version remain unverified.
- [ ] Physical Android checks require the owner's device; separate Android interface source is not in this project.

## Spotify Liked Songs import
- [x] Owner-only paged review with reconnect-for-permission guidance.
- [x] Explicit selection import retaining exact recordings, duplicate/exclusion protection and provider provenance.
- [x] 378 tests passed, 18 optional integration checks skipped; desktop/mobile fixture review/import checks passed; Cloud provenance constraint verified.
- [ ] Real Liked Songs import awaits owner reconnect granting user-library-read; current connection is confirmed but lacks this scope.

## One-step adaptive Supermix
- [x] Play my Supermix delivers to Spotify automatically; no manual playlist sync.
- [x] Likes, dislikes and preference changes reshape upcoming songs without restarting the current one; dislikes skip immediately (owner confirmed).
- [x] 389 tests passed, 18 optional skipped; fixture desktop/mobile Play and feedback checks passed.
- [ ] Real Spotify playback awaits owner reconnect and listening on a device.

## Technology Watch length
- [x] Add a substantive, source-grounded daily show to automatic and manual preparation, separate from Daily Mix headlines.
- [x] Test length safeguards (399 passed, 18 optional skipped) and request today’s edition for home-PC narration; 715-word script saved and worker recording.
- [ ] Finished audio audition waits on home-PC completion and owner listening; sandbox session cannot pass the existing Google owner gate.

## Clip highlighting accuracy
- [x] Replace proportional timing with measured MP3 excerpts and short audio-timed phrase transcripts; preserve saved moments and notes.
- [x] Verify frame timing against actual podcast audio, caching/failure tests, and fixture browser follow-along while seeking at 1.25×; 408 tests passed, 18 optional skipped.
- [ ] Full owner-session timing preparation/audition remains unverified; real saved-clip audio excerpt and three phrase transcriptions passed, but browser playback used fixtures.

## Cross-device last listening source
- [x] Add private source/timestamp and atomic episode source updates.
- [x] Stamp confirmed music commands and export state through queue/state and legacy fallbacks.
- [x] Make web Resume choose My Supermix without changing the manual queue.
- [x] 85 tests passed; live Cloud playing/paused/stale/legacy/web assertions passed with rolled-back fixtures; app checks passed and running endpoints deny anonymous access.
- [ ] Real cross-device Spotify resume awaits owner Google sign-in; sandbox remains at the private sign-in page.

## Podcast refresh and compact queue
- [x] Verified live dispatch reaches feeds; re-bound schedule, added one 6:20 Eastern retry and tested atomic recovery. Current reader refreshed real Planet Money successfully.
- [x] Show per-feed manual refresh progress and collapse RSS entry behind (+).
- [x] Compact queue metadata and add moving-card drag previews with live placement.
- [x] 37 focused tests, rollback-only Cloud retry checks and desktop/mobile fixture interactions passed.
- [ ] First overnight run of published current reader awaits publishing and the next 6 a.m. Eastern check; private owner-page interactions require Google sign-in.

## Android Create, Settings and voice notes
- [x] Shared Create, profile, home PC and voice-note rules for web and phone; new phone endpoints documented.
- [x] 78 endpoint tests, a rollback-only Cloud check of create retries and preload refresh, and 401 on every running route.
- [ ] Web Save preferences, Pause worker and preload count now save through the shared helpers; a signed-in browser check awaits owner Google sign-in.
- [ ] Nothing was created, saved or retried from a real phone.

## Android music management
- [x] Phone endpoints for the Music screen (overview, preferences, library sections, adding, stations, mix, Liked Songs) sharing the web's save rules; documented.
- [x] 72 endpoint tests (401 on every route, owner isolation, validation, retry safety).
- [ ] Web Music saves now go through the shared helpers; a signed-in browser check awaits owner Google sign-in.
- [ ] Nothing was saved or imported from a real phone or against live Spotify.

## Next-day preparation retries
- [x] Limit provider-block pauses to the edition day; each next day automatically gets a fresh attempt, preserving same-day safety and explicit worker pause.
- [x] Rollback-only Cloud tests passed across four consecutive blocked days, including same-day pause, single-flight, interrupted-work preservation and owner protections.
- [x] All 22 existing preparation tests passed, including live Cloud single-flight and anonymous denial checks.
