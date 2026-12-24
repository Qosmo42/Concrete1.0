<!-- LOVABLE:BEGIN -->
> [!IMPORTANT]
> This project is connected to [Lovable](https://lovable.dev). Avoid rewriting
> published git history — force pushing, or rebasing/amending/squashing commits
> that are already pushed — as it rewrites history on Lovable's side and the
> user will likely lose their project history.
>
> Commits you push to the connected branch sync back to Lovable and show up in
> the editor, so keep the branch in a working state.

## What Lovable manages

Rules outside this block are the project's own. Change the pieces below in
Lovable, not by hand. With the [Lovable MCP](https://mcp.lovable.dev)
connected, `send_message` asks Lovable to do it; otherwise ask the user to
use the editor.

- **Database.** Do not add or edit `supabase/migrations/` or `drizzle/`.
  Ask Lovable to change the schema.
- **Generated files.** Do not edit a file whose header says it is automatically
  generated.
- **AI gateway.** Keep model calls on Lovable's gateway, and keep
  `LOVABLE_API_KEY` out of browser code.
- **Connectors.** Lovable provides native connectors. `list_connectors` shows
  which are enabled; `add_connector` only returns the dashboard link. When a
  connector is enabled, calls go through the connector gateway and need
  `LOVABLE_API_KEY`. When Lovable does not provide one, users can bring their
  own key and store it in Secrets.
- **Secrets.** Lovable manages them. Do not put secret values in the repo.
<!-- LOVABLE:END -->

## MickeyRadio architecture
- Keep the audio element and shared listening state in the root RadioProvider so navigation never restarts playback.
- The station registry is client-safe metadata shared by browsing and queue logic; add stations there and in the database together.
- Guest content consists only of clearly marked, general development fixtures; all account-owned content uses owner-scoped Cloud RLS and private storage.
- Persist preferences, bookmarks, queues, and progress to Cloud, never browser storage; update progress periodically and at playback transitions to limit writes.
- Keep any AI script generation in authenticated server functions using the Gateway SDK; preserve unknown outcomes. Audio rendering uses the home worker only, with no cloud TTS fallback.
- Use actual audio duration for queues and speed-adjusted budgets.
- PWA support is manifest-only in this milestone; do not add offline workers without the guarded PWA workflow.

- Manual public podcasts use the fixed rss2json reader, bounded validated metadata, and owner/feed/GUID deduplication; never server-fetch arbitrary feed or enclosure hosts. Why: avoid SSRF.
- Personal source access uses the singleton source_owner role, initially claimed only after confirmed app identity matches the connected mailbox; it then stays pinned to that user ID to prevent visitor access.
- Content source helpers live in content-sources.server.ts behind authenticated functions; bounded reads create private Cloud drafts, with narration separate and source privacy enforced server-side.
- Shared Telegram delivery uses a signed forwarding route, single-use owner pairing and update-ID deduplication; never replace another app's bot webhook.
- Worker job transitions live in atomic PostgreSQL functions; claims lock the token then jobs, and enqueue serializes by episode before locking jobs, avoiding duplicate work and lock-order deadlocks.
- Worker tokens and leases are hash-only in Cloud, with explicit secret-column revokes; privileged worker operations first authenticate the token and scope every job to its owner.
- Signed upload routes stream bounded MP3s to immutable attempt paths, with owner/attempt/expiry-bound HMAC and worker authentication; verify stored metadata before atomic completion.
- RadioProvider polls only while audio is pending and owns the auto-play intent; queue persistence triggers bounded upcoming-script preloading without timer jobs in Cloud.

- Listening pages live under the client-only _authenticated owner gate; root RadioProvider preserves audio across navigation but fetches private state only after server-verified owner access.
- Owner access is pinned by the singleton source_owner role, claimed only by a confirmed Google OAuth identity; private functions use requireRadioOwner and Cloud policies require is_radio_owner. Public worker/Telegram routes keep their independent token/signature authentication.
- MickeyNotes reads use the existing gateway connection through mickeynotes.server.ts, with bounded validated pages; draft saving re-reads the selected resource server-side and forces personal privacy to prevent caller-supplied content or privacy downgrades.
- Telegram forwarding: 400 only for invalid input, 500 for storage failures. Why: MickeyNotes retries transient failures.
- Daily mixes use fixed connected sources, owner/day/source-stable episode IDs and worker_enqueue for retry-safe home narration; sample episodes never enter account playback or drive selection. Why: real programming replaces fixtures without duplicate audio jobs.
- Source scripts use spoken formatting: no feed timestamps/entities; links stay outside narration.
- Daily mix source order is calendar, weather, then summarized stories rotated across fixed feeds; Calendar guest names exclude self, resources and declines, and never imply attendance. Why: personal agenda leads without inventing people context.
- Filter Calendar events with includeCalendarEvent before formatting, links, and guest-context reads; version Calendar editions when filtering changes. Why: excluded appointments must not leak into narration or reuse stale audio.
- Automatic meeting context lives in meeting-context.server.ts: bounded exact full-name matches only, reject namesakes/incomplete search pages, and append existing context only to the personal Daily Mix. Why: owner-approved meeting preparation must not guess identities.
- Filter owner-excluded familiar coworkers before meeting-context lookups and read limits, while preserving calendar events. Why: overviews need useful preparation, not repetitive coworker introductions.
- Daily-mix failure logs: source, stage, error code only; never provider bodies or DB details.
- Source HTTP reads use fetchSourceResponse with manual redirects and explicit 3xx rejection. Why: the deployed runtime rejects redirect:error without a compatibility flag, while following redirects could leak credentials or bypass host validation.
- Ripple Recall retrieval uses ripple-recall.server.ts through owner-protected GET functions and the existing gateway connection; render source HTML as text only. Why: browsing due content must never grade, mutate, or load embedded remote media.
- VoiceNoteCapture lives under the root RadioProvider; owner-protected voice-notes functions transcribe bounded recordings and keep private Cloud drafts by stable capture ID. Why: navigation must not lose a capture, retries must not duplicate notes, and read-only MickeyNotes credentials must never be used for writes.
- MickeyNotes capture uses its separate create-only key after a private draft save; reuse capture IDs on uncertain sends. Why: retries must not duplicate notes or use read credentials.
- Chapter Walk lineup: read-only /recommendations; explicit Add imports and queues recordings. Why: never alters reviews.
- Clips keep exact source markers in Cloud; root playback owns replay and measured phrases in clip-timing modules. Why: text must track audio without a second player.
- Podcast curation is atomic in curate_podcast_episode; a queue trigger mirrors inbox_state. Why: lists stay aligned.
- Daily Mix is one owner/day-stable combined episode filling all three morning slots. Why: no schema change.
- Spanish Radio: Sofia level/reviews via read-only gateway (hola-sofia.server.ts), else profiles.spanish_level.

- Editorial claims are atomic; expired uncertain runs without episodes permit bounded manual retries, never automatic replay. Denial/refusal blocks only that day; retry each next day. Why: avoid duplicate costs and permanent stalls.
- Feedback is owner/episode/dimension-scoped; immutable remakes use owner/original/request-derived IDs and never replace audio or queues. Why: preserve working recordings and retry identity.
- Preferred drives share radio-preparation.server.ts across scheduled entry points, use preload jobs, and exclude generated drives and Chapter Walk/publisher audio from narration sources. Why: avoid recursive shows and preserve existing recordings.

- Music is a separate root-persistent listening mode; music.ts/music.server.ts own independent selection and music-spotify.server.ts owns provider credentials/catalog/playlists. Why: Spotify metadata must not become a listening profile or narration source.
- Spotify OAuth is owner-started PKCE with encrypted, single-use owner-bound state; only explicit mapped private playlist operations and opt-in refresh can mutate Spotify. Why: preserve credential privacy, unknown outcomes, and the manual spoken queue.
- Liked Songs import lives in music-library.server.ts: read-only bounded pages, owner-authorized ID-only selections re-read server-side, duplicate-preserving inserts and spotify_library provenance. Why: explicit favorites retain exact recordings without inference, export leakage or overwriting exclusions.
- Live Supermix (music-live.server.ts): one Cloud-claimed playlist; feedback saves, Next only for a disliked current song, then background rebuild under the claim. Why: fast, non-overlapping, no replayed Spotify writes.

- Browser Spotify lifecycle follows src/lib/AGENTS.md to avoid stale destinations.
