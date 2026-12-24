# Chapter Walk in MickeyRadio

Chapter Walk Radio now browses the owner's existing books, memory palaces, chapters, and normal/deep recordings through https://chapterwalk.com/api/public/mickeyradio. The existing CHAPTER_WALK_SHARE_KEY stays server-only; the source app and its key are unchanged.

Open Chapter Walk Radio (or Integrations → Browse Chapter Walk), choose a book and chapter, then select Chapter walk recording or Deep walk recording. Play existing recording or Add existing recording to queue measures its actual duration, re-reads the chapter and audio server-side, and stores an owner-private episode in MickeyRadio. The root player handles playback across navigation, clips, queueing, and progress. Repeated imports reuse an owner/chapter/mode-stable ID.

## Listen through a whole book

Choose a book and **Normal** or **Deep**, then Play/Continue. Full existing chapter recordings play in numeric order in a separate root-owned book session; navigation, Next/Previous and media controls retain that session without adding or replacing manual queue entries. The last selected chapter and mode are saved separately per owner/book in `chapter_walk_book_positions`. Continue deliberately starts that chapter at source position zero, even if its ordinary episode progress has a saved timestamp. Starting a different episode, playing a clip, signing out or a remote playback takeover ends the local book session. A missing chapter or recording stops playback with a named warning; there is no automatic skip, alternate-mode fallback or new narration. The source app's learning and reviews remain unchanged.

Every Chapter Walk recording uses `profiles.podcast_playback_speed`, whether played from a book, the station, the queue or Clips. Changing speed during Chapter Walk changes only that podcast preference. Other stations retain their other-content preference. Book playback never adds or replaces queue entries; completion still removes that exact recording if it was explicitly queued earlier, matching the existing finished-item rule. Android receives additive speed-category metadata, but its separate client must adopt it; whole-book controls are web-only in this update.

Missing audio stays unavailable. MickeyRadio never requests Chapter Walk generation or home-worker narration for imported audio. Imported episodes are personal and non-sample. No source content, progress, or review state is modified. Source text is rendered as plain text, and no source images or embeds load automatically.

All reads and imports require MickeyRadio's verified Google owner via requireRadioOwner and return Cache-Control: private, no-store. Requests use fixed validated paths, bounded responses, HTTPS audio validation, timeouts and redirect rejection; the caller cannot supply content, URLs, scripts or another owner.

Existing Chapter Walk audio URLs retain their source hosting access rules (currently public to URL holders); this integration does not make those files private at the source. They are shown only inside the owner-gated MickeyRadio experience.

## Verification

Whole-book update: 322 tests passed (18 optional integration tests skipped); subsequent focused tests also passed after final changes. Real read-only Chapter Walk tests verified Normal/Deep WAV duration headers. Desktop/mobile browser fixtures exercised returning to Luke 6 at position zero, saved podcast speed and speed edits, independent book/mode bookmarks, navigation retention, UI/media chapter controls, completion and final-chapter stopping, named missing recordings, cancelled starts, queue preservation and completion of an explicitly queued duplicate. Cloud queries verified RLS, owner-scoped policies and authenticated grants with no anonymous table access. A real owner-browser check remained on the Google sign-in screen; it did not play or change the owner's recordings or book positions. Source playback under the owner's real Google session and the separate Android client remain unverified.

Live production reads validated all 66 books, Mark’s 16 chapters, chapter details, and existing normal/deep WAV recordings; bounded range reads confirmed existing media is reachable. Rule tests cover validation, fixed GET paths, missing audio, source re-reading, measured-duration persistence, personal privacy, passenger-safe exclusion, stable owner-scoped IDs, and provider-error privacy. Browser development fixtures exercised book/chapter selection, unavailable deep audio, queue import, root playback, navigation retention and mobile layout. Both anonymous and non-Google read/import requests were denied by the real handlers.

A real owner-session episode save and playback remain unverified: the sandbox session is not a confirmed Google OAuth session and is correctly rejected. Publish MickeyRadio, then try a real recording under the owner’s Google sign-in. Source-hosted media remains under Chapter Walk’s existing access rules.
