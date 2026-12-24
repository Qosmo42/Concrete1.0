# MickeyRadio content integration handoff

## Implemented here

Gmail inbox metadata (one batch, eight messages); primary Calendar events (next 24 hours); NWS Marietta, GA forecast; Ars Technica headline feed. Owner-only personal access is claimed only after verified app email matches the connected Gmail profile and is permanently pinned by a unique source_owner role. No visitor may grant themselves a role. Drafts and source links persist privately in Cloud. Narration is a separate user action queuing the final draft for the home-PC worker (worker-api.md), with personal sources locked to personal privacy and no cloud TTS fallback.

The app currently has no owner account. Sign up/confirm using the connected Gmail address, then pull a personal source to bind that verified user ID. A different verified mailbox is denied. Subsequent access uses the fixed user ID, not an editable profile.

## Other source apps must add supported read-only sharing

Snapshots inspected on December 6, 2026. This chat cannot write into the source projects or directly read their private database records.

- MickeyNotes: existing exported tools cover LinkedIn tracking only. Add owner-scoped note search, note read and people context with bounded output and cursor pagination.
- Chapter Walk: add owner-scoped palace/chapter reads and existing-audio-only lookup; no generation or uploads on GET. Never invent or replace existing palaces.
- Ripple Recall: add user-scoped subscribed decks and due cards/passages/palace locations. Preserve original review semantics; listening does not grade or mutate reviews.

For each source, implement and document an authenticated side-effect-free identity check plus read-only retrieval endpoints, exact deployed API base URL, authentication scheme and bounded request/response schemas. Use read-only authorization scopes and private response caching. Once available, link a custom connector and test its generated-app credential path before implementing MickeyRadio readers. Chat MCP access alone does not give MickeyRadio runtime access.

## Shared Telegram bot forwarding

Do not call setWebhook or deleteWebhook: the bot continues serving https://mickeynotes.com/api/public/telegram/webhook.

MickeyRadio receiver: POST https://project--aad08a55-0dba-46f4-9812-617e4e1109d9-dev.lovable.app/api/public/telegram/forward (preview); after publishing, use https://mickeyradio.com/api/public/telegram/forward.

In MickeyNotes, keep its existing Telegram signature validation and processing. Forward the original Telegram JSON update from the server to the receiver with X-MickeyRadio-Forwarding-Secret computed as base64url SHA-256 of `mickeyradio-forwarding:` followed by the same linked TELEGRAM_API_KEY. Never send or expose this key itself, and never put the derived secret in client code. Both apps must use the same workspace bot connection. Forwarding errors must not undo MickeyNotes processing; persist pending deliveries and retry them durably. The receiver stores duplicate update IDs only once.

Pairing: signed-in source owner prepares a 10-minute /radio code in MickeyRadio and sends it to the existing bot after forwarding is enabled. Only private chats where sender ID equals chat ID are eligible. The code is single-use and links the chat to the fixed owner. Unknown chats are ignored. Messages from the linked chat enter a private inbox. Outbound messages go only to that linked chat. Forwarded messages are not narrated automatically.

## Checks and limitations

No scheduled polling, research LLM, automatic narration, email-body reads, account-wide mail sync or provider-account mutation is included. All reads are bounded and time-limited. Read-only credential probes succeeded for Gmail, Calendar and Telegram. Actual owner personal retrieval requires an owner app account. Source app sharing/forwarding must be deployed from those projects before their adapters can be verified.
