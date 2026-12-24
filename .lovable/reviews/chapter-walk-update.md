# Chapter Walk rule coverage

Chosen books must play full existing recordings in the selected Normal/Deep mode, restart the remembered chapter on Continue, use podcast speed, flag missing chapters, and never automatically add or replace manual queue entries.

| Place read or exercised | Result |
| --- | --- |
| ChapterWalkPanel book picker and individual chapter actions | Book Play/Continue restarts the saved chapter; individual imports remain available; missing source audio is not generated. |
| ChapterWalkLineup and prepareChapterWalkLineup | Recommendations still read existing source recordings; only the explicit Add action queues them. Background imports do not move book bookmarks. |
| RadioProvider startBook/playAt, ordinary play, seek, Next/Previous, Media Session and ended | Separate root book session survives navigation; all chapter navigation uses that session; explicit Continue starts at zero. Ordinary selections and clip replay leave it. Completion removes only an explicitly queued copy, never adds or replaces items. |
| RadioProvider shared-state/handoff and sign-out | Remote takeover or sign-out clears local book intent; existing exact source-time handoff is unchanged. Read, not exercised against real devices. |
| Station Play, EpisodeCard, Queue and Clips | All reach the root player and the shared Chapter Walk speed classification. Read; book/queue/navigation playback exercised with fixtures. |
| Settings and root speed setter | Saved podcast preference is used and edited for Chapter Walk without changing other-content speed or faking a publisher. Fixture playback and preference save exercised. |
| startChapterWalkBook, source readers and WAV headers | Re-read fixed source metadata and use whole source WAVs, retain owner/mode-stable episodes; missing modes have typed warnings and no fallback. Unit tests plus real read-only source/header checks passed. |
| chapter_walk_book_positions | Owner/book-specific chapter and mode, written only after an accepted client start; cancelled loads cannot move it. RLS/policies/grants queried, anonymous access revoked. Fixture persistence tested; real owner write not exercised. |
| playback_save_internal | Null queue input preserves manual queue; book starts and ordinary chapter advancement omit queue writes. Read plus browser network assertions. |
| Morning preparation and hourly station-readiness | Existing Chapter Walk recommendation imports are unchanged and do not start a book or move its bookmark. Read. |
| Listener episodes/queue/drive, preferences and progress | Additive speed category advertises podcast speed for Chapter Walk; owner preference scope and queue semantics preserved. Listener regression tests passed. Native client code is not in this project and still needs adoption. |

Real owner-browser playback could not be checked because the sandbox session remained on the required Google sign-in screen. No real listening state or book bookmark was changed for that browser check.