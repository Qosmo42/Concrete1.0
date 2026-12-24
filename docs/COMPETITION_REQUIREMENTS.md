# Competition Requirements — PLAI COLLECTIVA 2027

This document separates owner-approved rules from unresolved organizer decisions and technical upload defaults. Technical defaults are not public competition rules.

## Roster decision — 16 December 2026

The operator approved FLAGHUNT 2–3 and PLAITHON 2–5 students, including the leader and excluding the required teacher advisor. CLASH remains five main players with at most one optional substitute; SONIC remains 3–8 students. The roster-related pending interpretations in the historical table below are superseded. The approved terms still contain the previous FLAGHUNT and PLAITHON counts and require an authorized legal update; do not silently change the existing legal text or acceptance records.

## Common owner-approved requirements

- Registration fee is IDR 0. There is no payment or payment-proof step.
- Website registration is the approved replacement for Google Forms, subject to the registration activation gates.
- Eligible school levels are SMA, SMK, MA, and equivalent. SMP is retained only for historical records and is rejected for new participant input.
- Every entry records the verified account email, team name, school name, province, regency/city, leader name and NISN, WhatsApp contact, student name/NISN data, and one teacher advisor name/NIP.
- Student ID files are required for the leader and main roster. Portraits are required for the leader, main roster, and teacher advisor.
- NISN, NIP, WhatsApp, game IDs, and server/zone IDs are stored as strings.
- Capacity is unlimited and represented by `quota_policy=unlimited` plus a null `quota`. Finalist limits never reserve or cap registration capacity.

## Competition rules

| Competition   | Approved category and rules                                                                                                                                                                                   | Pending interpretation                                                                                              |
| ------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------- |
| PLAITHON      | Hackathon; proposal submission; Pakta Integritas and AI Usage Log; maximum 10 finalists; event day 15 January 2027; one advisor                                                                               | Whether five includes the leader; minimum roster; final attachment templates/structure; judging workflow            |
| PLAI FLAGHUNT | Capture The Flag; common documents; maximum three participants; event day 14 January 2027; one advisor                                                                                                        | Whether three includes the leader; minimum roster                                                                   |
| PLAI CLASH    | E-Sport, Mobile Legends: Bang Bang; main roster max five including captain; one substitute maximum; game ID for captain/main roster/substitute; one advisor; event day 16 January 2027                        | Minimum main roster; whether substitute is mandatory; substitute document rules; whether server/zone ID is required |
| PLAISONIC     | Band; flexible roster, one leader, one advisor; instrument or performance roles for each member including leader; multiple/custom roles; required band video; maximum 10 finalists; event day 17 January 2027 | Minimum roster and final media submission instructions                                                              |

The 10-team Hackathon/Band finalist limits are stored separately as finalist metadata. Selection is disabled; no team is automatically selected.

## Technical file defaults

These limits are configurable per `CompetitionRequirement` and are engineering defaults only:

| File                          | Allowed detected content      | Maximum |
| ----------------------------- | ----------------------------- | ------: |
| Portrait                      | JPEG, PNG                     |   2 MiB |
| Student ID                    | PDF, JPEG, PNG                |   5 MiB |
| Hackathon proposal            | PDF                           |  20 MiB |
| Integrity pact / AI usage log | PDF per configured attachment |  10 MiB |
| Band performance              | MP4, MOV                      | 500 MiB |

Server-side content MIME, filename extension, file signatures, suspicious filename patterns, configured byte limit, and SHA-256 are checked. PLAITHON attachments are grouped so either one combined PDF OR both separate PDFs satisfy the grouped requirement; the current separate rows remain and the combined option is available. Do not require both configurations at once. Submission requires scanner-clean documents. The application does not read a whole video into PHP memory; a resumable chunk flow is implemented, negotiating chunk sizes against current PHP limits. The project-specific ClamAV development daemon is now available and fail-closed; production PHP-FPM, web/proxy request size/timeouts, temp disk, private storage capacity and production scanner still require verification before accepting 500 MiB files. The video maximum is a technical default, not a guarantee of safe production capacity.

## Pending organizer decisions

Registration remains closed until the official closing date, minimum counts, two team-size interpretations, substitute rules, server/zone ID policy, final document templates, eligibility details, duplicate/account policy, privacy/consent, retention, and authorized processing language are approved and configured. No migration or seeder is applied automatically.
