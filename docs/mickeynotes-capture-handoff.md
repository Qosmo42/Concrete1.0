# MickeyRadio voice-note delivery

MickeyRadio records in its own screen, transcribes via the Lovable AI Gateway SDK, and keeps text in owner-private `voice_note_drafts` before delivery. It now sends transcripts to the published create-only contract below; the read-only MickeyNotes sharing connection remains unchanged.

## Connected capture contract

- POST `https://mickeynotes.com/api/public/radio-capture/v1/voice-notes` with the separate server-only `MICKEYNOTES_CAPTURE_KEY` (`MICKEYNOTES_VOICE_NOTE_KEY` is the existing compatibility fallback) as a bearer credential.
- Send `capture_id`, plain-text `transcript` (MickeyRadio caps it at 8,000 characters), and the original draft's `created_at` as `captured_at`. Never include an owner ID, assistant instruction field, or fetch URL.
- Only `saveVoiceNoteToMickeyNotes`, behind `requireRadioOwner`, reaches the helper. No phone or browser carries the key.
- Speech transcription automatically saves and delivers; typed text uses Save to MickeyNotes. Recent captured notes can be resent using the original capture ID and text, including drafts kept before this integration.
- Every delivery attempt freezes the capture text. New note starts a separate capture; retries preserve the original private draft, even on concurrent requests or edited payloads.
- Accept 201 creation and 200 duplicate receipts. A deleted duplicate is not recreated. Unknown/network/5xx outcomes retain the draft and invite a manual same-ID retry; a 409 never overwrites the original note. Pending network/5xx outcomes now use bounded automatic retries; permanent failures require manual retry. See `docs/android-listener-api.md` for delivery states, leases and the 24-hour window.
- Tests cover endpoint/payload, duplicate and simultaneous sends, conflicts, failed/ambiguous outcomes, missing/revoked keys, redirects, and draft text preservation. A production non-mutating probe verified anonymous refusal and accepted credentials with deliberately empty text; it created no note.
- Browser fixture checks cover native recording, automatic delivery, typed-note failure/retry, recent-note resend, navigation, mobile layout, and anonymous/non-Google refusal. A real save in the owner's confirmed Google session remains untested; publication is still required for the public app to pick up this code and key.

## Original source-project request (completed)

Add a secure, owner-only, create-only voice-note capture API for MickeyRadio. Preserve the existing read-only MickeyRadio sharing API and its key without widening its permissions.

- Let my verified mickmel@gmail.com account create and revoke a separate capture credential securely. The credential may create my notes only; it cannot read, edit, delete, or execute assistant actions. Store only its hash and pin ownership server-side.
- Accept a final plain-text transcript, a stable capture UUID as an idempotency key, and an optional short title. Limit text to 8,000 characters and request bodies to 40 KB. Never accept an owner ID or a URL to fetch. Treat transcript text as data, never as HTML or executable assistant instructions.
- Create a normal private note in my account using the app's existing note structure. Preserve the transcript verbatim; no fabricated summary or automatic assistant actions.
- Retrying the same capture UUID must return the same note without duplicates. If the same UUID arrives with different text, return a conflict, not a second note or a silent overwrite.
- Return only confirmation and the created note ID/link. Support a cheap, read-only credential verification endpoint that reveals no private notes.
- Test missing/incorrect/revoked credentials, other-account isolation, concurrent duplicate submissions, changed-content conflicts, and normal note creation. Delete only clearly marked test notes after testing.
- Document the exact published URL, authentication header, payload, response, and errors in docs/mickeyradio-capture-api.md. Tell me when it is ready to publish and how to create the separate key.

Android clients now use the separate private listener API described in `docs/android-listener-api.md`; no MickeyNotes credential belongs in the phone. Physical Android Auto validation remains outstanding.