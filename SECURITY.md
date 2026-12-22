# Security and privacy boundary

Keyprint has two separate modes. The offline app has no server. The [optional server trial](pilot/README.md) measures volunteer attempts in a separate field. Neither mode authenticates users, controls access, replaces a second factor or recovers accounts. Never enter a real password.

The following three sections describe the offline app.

## What stays in the tab

The app listens for key events only on its own test field. It uses no global hooks, telemetry or storage APIs for the profile. The page loads local assets. The content security policy disables connections and form submission. When hosted, the hosting provider still receives ordinary requests for page files.

Enrollment holds the sample timings in memory while computing the template. The phrase verifier uses a random 16-byte salt and PBKDF2-HMAC-SHA-256 with 600,000 iterations and a 32-byte result. This work factor follows [OWASP's PBKDF2 guidance](https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html). Browser string comparison is not a server-side constant-time verifier.

The current report retains timings and, only when requested, the correct typed characters for display. Recent history retains four summaries. Character labels can reconstruct the entire test phrase. Do not screen-share a private trace. Refresh or reset before giving the device to someone else. JavaScript cannot guarantee immediate erasure from memory or control browser extensions, clipboard history, OS swap, autofill or screenshots.

## What leaves the tab

| Explicit action | Contents | Handling |
| --- | --- | --- |
| Export CSV | Position, baseline, observed and adjusted times, deltas, tolerances, exclusion flag and similarity | Plain text. Treat timings as sensitive even without key labels. |
| Export profile | Salt, verifier and all enrolled timing templates inside an authenticated envelope | Use a private location. Never commit the file. |
| Copy key | A randomly generated 256-bit key, Base64 encoded | Store separately from the file. Anyone with both can open it. |

The browser uses [Web Crypto AES-GCM](https://developer.mozilla.org/en-US/docs/Web/API/AesGcmParams) with a fresh random 96-bit IV per export, a 128-bit authentication tag and the format identifier as additional authenticated data. A digest of the key gates profile changes in the current session. The plaintext key is shown once at enrollment and is not embedded in the exported profile. An import is size-limited to 64 KiB and checked for valid structure before it replaces the session. A lost key requires fresh enrollment.

## Why review can be necessary

Paste, autofill, incomplete releases and unsupported input methods can all be legitimate. Missing timing gets no score. A wrong phrase skips timing comparison. The app never silently retrains on a verification attempt.

Client code and event data are untrusted. Anyone controlling the page can change decisions. The system provides no replay protection or trusted device identity. Possession of the local profile key is not a production second factor. Do not use detailed per-key feedback on a real sign-in page.

For a real product, keep an independent server-verified authentication path and an accessible alternative. Obtain meaningful consent, minimize retention, validate error rates and evaluate bias. See [NIST SP 800-63B-4](https://pages.nist.gov/800-63-4/sp800-63b.html), especially its guidance on biometrics and password managers. This prototype makes no compliance claim.

## Optional server trial

The server runs only when explicitly installed and started. The offline page has no upload path to it. Never attach a timing collector to a real password field.

- **Before consent** the server receives ordinary page and asset requests. No samples are sent. A participant must opt in. A second typist sees a separate consent checkbox. These are interface controls. The operator is responsible for informed, voluntary participation.
- **Data flow** starts with a fixed public prompt checked by the client. The page submits two timing arrays, the selected condition and the current step only on submission. The trial header is a session capability. A staging host may also receive its own cookies. The Python API accepts neither typed text nor a client score. It cannot prove the prompt was typed, validate a claimed condition or establish that client events were genuine.
- **Retention** is in process memory. The pilot drops its references to the eight enrollment samples once the template is computed. It retains the template, counters, trial capability and owner binding until explicit deletion, process shutdown or 30 minutes after start. Closing or reloading a tab loses the token. It does not immediately delete the server record. Counts in a copied report or a public issue persist independently. Deletion is logical and cannot guarantee immediate memory erasure. A bounded queue of start timestamps supports global capacity checks.
- **Deployment** is loopback-only for the standalone entry point. For remote volunteers, use an authorized SSH tunnel or the authenticated FastAPI adapter behind HTTPS. Keep the host's authentication and CSRF protections, exact origin checks and quotas. Never trust a client-provided identity. The router rejects unknown payload fields and duplicate steps. This cannot prevent an altered client from reusing timings at a fresh step. See [OWASP on CSRF protection](https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html).
- **Disclosure** is manual. The default process disables Uvicorn's access log. Check proxy logs, external monitoring, debug output, crash dumps and browser extensions before inviting testers. Summary counts can still identify a person in a small group. Obtain permission before sharing them. Never hand a signed-in account to someone else.

## Reporting a problem

Use a synthetic phrase and fabricated timings in a reproducible example. Never attach personal traces, exported profiles, keys or credentials to an issue. If GitHub private vulnerability reporting is enabled, use it for sensitive findings.
