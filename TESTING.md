# Reproducing the checks

Use Windows, Node.js 24 or newer and Microsoft Edge. From the project folder run npm ci and npm run build.

- npm test runs rule, review, isolation, history and reply parsing tests.
- node tests/launcher.mjs checks simultaneous launches, fallback when the preferred port is occupied, safe reuse after that port is freed and lock release after exit.
- npm run test:server starts the bundled server against temporary storage twice and verifies that saved data survives a restart. It also checks encrypted messages, access restrictions, and stale edits.
- npm run test:browser runs the built UI in headless Edge. The harness uses a temporary database, disables the live AI key, and substitutes clipboard and download actions. It verifies the single dashboard, filters, edits, question selection, automatic reply updates, undo, unresolved answers, checklist, draft checks, history, second client, completion, reopening and layout widths from 320 to 1920 pixels.
- node tests/edge.mjs 390 home captures the narrow project library. Screenshots are saved in the working directory.

No test sends a WhatsApp message. Test the copy and paste workflow with the FitZone example in README.md. A live provider call requires separate configuration and consent.



