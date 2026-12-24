# MickeyNotes in MickeyRadio

Integrations → MickeyNotes offers Notes and People tabs. Search and open a result; use Next results / Next note page / First page for bounded pagination. Searches and selected resource/page live in the URL. Reads are owner-authenticated server functions using the existing `udc_mickeynotes` gateway connection. No credentials reach browser code.

Saving a private draft re-reads the selected resource and page server-side, copies existing text only, limits the script to 1,800 characters, and marks it personal in Cloud. The screen discloses shortening and partial note pages. Draft review and explicit home-PC narration remain separate; no retrieval generates audio. The database rejects non-personal MickeyNotes drafts. Passenger-safe queues exclude their narrated episodes.

## Telegram

The bot webhook remains `https://mickeynotes.com/api/public/telegram/webhook`. MickeyNotes forwards text updates with its signed forwarding header. Enable sharing in MickeyNotes, then prepare a pairing command in MickeyRadio and send it to the shared bot's private chat within ten minutes. Refresh the inbox to see pairing, send a regular text, and refresh again. Photos and voice messages are not forwarded. Retries use update-ID deduplication. Invalid payloads return 400; storage failures return 500 for retry.

## Checks and remaining verification

- Real app credential-path identity, note search/read, people search/context passed without outputting private contents.
- Owner verification, privacy, bounded page validation, shortening, passenger safety, single-use/expired pairing, and first-write-wins duplicate delivery are tested.
- Browser fixture tests exercised note/people search, read, private-draft review, mobile width, and anonymous rejection. The real retrieval handler rejected the sandbox's non-Google session before supplying fixture responses.
- Signed unpaired forwarding returned 200 without creating a pairing; unsigned forwarding returned 401. The existing Telegram webhook was checked without changing it.
- The sandbox-issued test session is not a Google OAuth session. Real owner draft persistence and narration are not claimed as browser-verified; use the owner's actual Google session to save a draft. Real `/radio` pairing and Telegram send/receive still require the owner to send messages. Actual Kokoro output requires the home PC worker.