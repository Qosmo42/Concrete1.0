# UX Writing Guidelines

- Write public and participant copy in natural, concise Indonesian; address participants as “kamu”.
- Use straightforward, professional Indonesian in organizer tools.
- Explain the next useful action in errors and empty states when the application knows it.
- Describe registration states consistently with `resources/js/lib/registrationStatus.ts`; do not expose raw enum values.
- Do not claim a submitted registration is approved or a transferred file is accepted.
- Keep HTTP details, scanner diagnostics, checksums, internal IDs, paths, and exception text out of ordinary user interfaces.
- Use only organizer-confirmed rules, schedules, contacts, and competition facts. Keep unresolved decisions fail-closed.

## Authentication

- Give each form one clear action, such as “Masuk sekarang”, “Kirim tautan pemulihan” or “Konfirmasi kata sandi”. During submission, use the action in progress and preserve the entered values according to the form's reset policy.
- Distinguish the time-based “kode autentikasi” from a saved “kode pemulihan”. Use “kunci pengaturan” for the manual authenticator setup key.
- Explain password requirements using the rules returned by the server. Keep the field label visible when its placeholder disappears.
- Sign-in errors should describe the email and password combination together. Use the server-approved recovery response and avoid adding account lookup details.
- Distinguish creating an account from entering a competition. Only offer account creation when the account-registration feature is available.
