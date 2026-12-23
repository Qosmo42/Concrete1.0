# Security & reliability notes

## Threat model
This application accepts untrusted document text and server-configured model responses. The model has no execution tools. A document cannot invoke a shell, read filesystem paths, select a provider URL, or access another workspace through a tool. Source text and model outputs are rendered as text nodes, not HTML. Backend scope checks apply before retrieval and source viewing. Upload filenames are basenames, not write paths.

## Defensive controls
- Random 256-bit opaque workspace-cookie token, HttpOnly/SameSite Strict; HTTPS Secure flag available.
- Parameterized SQLite operations and explicit workspace/document scope; selected IDs are checked.
- Known extension allowlist, upload byte cap, Office ZIP expansion limits, PDF page/text limits, chunk limits, workspace quotas.
- Restricted same-origin browser policy, origin check on state-changing requests, no CORS allowance, CSP and no-store API responses.
- Content is never inserted in a system instruction; suspicious imperative sentences are excluded from answer evidence. This is a heuristic and does not detect all prompt injection.
- Opt-in Gemini per request with disclosure of question, selected document names and excerpts (including the full indexed text of short documents when using full-context mode), server-side secrets, no arbitrary per-user URL resolution.
- Generated claims must cite known identifiers and exact substrings; numeric literals must occur in the cited extract. Provider failure or malformed claim returns extractive answer.
- Tests cover session isolation, cross-origin rejection, prompt injection fixture, unsupported format, scanned PDF, missing evidence, invalid model citation and fallback.

## Known gaps before public deployment
A prototype workspace cookie is not a production login. Add authenticated accounts, tenant provisioning, immutable audit IDs, per-user quotas, request/body limits at the reverse proxy (including chunked uploads), malware scanning and isolated parser processes, retention/deletion schedules, encrypted storage, private network routing, live-provider timeouts/circuit-breakers and monitoring. CSP and quote checks are defense in depth, not proof of safe or correct generation. SQLite and Qdrant are not a distributed transaction; remote writes/deletes may be incomplete during failures. There is no background worker or recovery queue. Use a private network and avoid sensitive files in the demo. 
