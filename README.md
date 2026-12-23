# BriefReady · Freelancer workspace

Double-click Start-BriefReady.cmd on Windows with Node.js 24 or newer installed. No package installation is needed. The launcher opens the dashboard in your browser and prints its address. If port 4178 is busy, it selects an available local port. Running the launcher again reopens the existing workspace. Leave the original window running while you work. If a previous release is still running during an update, wait for Saved, press Ctrl+C in that original window and launch again. To upgrade from the older release, export any open brief first and stop the old server with Ctrl+C. Its project existed only in memory. Old account files are ignored.

## Work with clients

1. Choose New project, select or enter a client name and add a project title. Paste one client's original message. Choose Analyse request.
2. Check each extracted requirement against the highlighted words. Edit a line, keep an idea separate or ask for clarification. Only supported, confirmed lines enter the checklist.
3. In Questions, edit and select questions. Choose Copy questions and send them to the client in your preferred messaging app.
4. Open Reply in the correct project. Paste one or more answers and choose Analyse reply. Clear matches update the requirements, brief, questions, checklist, draft comparison and export immediately. The original request stays locked. Check the summary and use Undo updates before making further edits if needed. Review uncertain, conflicting or unmatched changes separately. A vague acknowledgement does not resolve a question.
5. Use History to inspect prior versions, questions, raw replies, draft checks and checklist states. Wait for Saved before closing. Unsaved form input and text you have not analysed are temporary. Mark complete moves a project into the Completed filter. Reopen project returns it to Active. Search by project or client.
6. Review an outgoing draft with Draft check and export a plain-text brief. Treat mismatches as prompts to review wording.

## Try a second client

**Client** FitZone Fitness

**Project** Membership website

> We need three pages (Home, Plans and Contact). We might need online payments. Budget is around 60k. We need the site live by 20 March 2027.

**Reply**

> We need online payments. Our fixed budget is INR 60000. I will purchase the domain and hosting.

Check that payments, budget and hosting updated automatically. Check the updated checklist and History. Open the bakery project to verify its original scope remains separate.

## Storage and privacy

This is a single-person app with no sign-in. Anyone with access to the running local service can see every client. Keep it on your computer and lock your Windows session when leaving. Projects have separate IDs and version checks. If a second tab edits an old version, copy any outstanding edits before reloading.

The server binds to 127.0.0.1. Project request and response bodies use JOSE encryption over local HTTP. The local app and public key are delivered over HTTP. This does not authenticate the server against a compromised device. Do not expose the service publicly.

The encrypted SQLite database is .local/projects.db. The AES-256-GCM key is protected by Windows CurrentUser DPAPI in .local/vault.dpapi. Preserve both files and the corresponding Windows profile. Back up the entire .local directory privately with the server stopped. Losing the key or Windows profile may make the data unrecoverable. If using an externally managed BRIEFREADY_KEY, set a consistent random 32-byte base64 value from the first launch. Clipboard text, external messages and downloaded exports are outside the local vault.

Rules work offline. Optional Groq analysis requires GROQ_API_KEY on the server and separate consent on each message. Inspect the masked preview before opting in. Names or business details may remain visible. If the provider is unavailable, local rules still run. Always review wording and matches before approving.

## Development

Use npm ci, npm test, npm run build and npm start. The bundled application requires the local server. Test instructions are in TESTING.md.



