# Event Source Discrepancies

Sources inspected:

- [Timeline V2 spreadsheet](https://docs.google.com/spreadsheets/d/15iQrMEwx-EZsSFfHD5XahoAV8pAhDsJqs0-za-JzThk/edit?gid=925784899#gid=925784899)
- [Referenced event proposal](https://docs.google.com/document/d/1dsm6tmzOkEf0uxqoRMUJVJM8218znPnrTKsd_MCnC7A/edit)

| Finding                                                         | Evidence                                                                                                                                                      | Handling                                                                                                                                                                       |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Submission close date is inconsistent                           | Spreadsheet row shows 10 January 2026 even though Open Submission starts 10 December 2026; the newer approved Grand Design presentation (slides 4–5) says 10 January 2027. | Use 10 January 2027 as the public calendar date. No operational closing timestamp is configured because the exact hour remains unapproved. |
| PLAITHON description has wrong category text                    | Spreadsheet's competition date description says E-Sport, while its competition name/category and proposal identify Hackathon.                                 | Seeded public description identifies PLAITHON as Hackathon; the source discrepancy is documented.                                                                              |
| PLAI SONIC description has wrong category text                  | Spreadsheet's competition date description says E-Sport, while its competition name/category and proposal identify Band.                                      | Seeded public description identifies PLAI SONIC as Band; the source discrepancy is documented.                                                                                 |
| Exact times are incomplete                                      | Spreadsheet has no exact event/competition times. The master proposal provides 08:00–10:45 WIB for the opening ceremony only.                                 | Other entries are date-only and display without a time. The proposal opening time is used with its source documented.                                                          |
| PLAI CLASH game title/format                                    | Phase 9.1 source reconciliation left the title unresolved. The owner subsequently confirmed Mobile Legends: Bang Bang; tournament format remains unconfirmed. | Use the owner-confirmed game title; do not invent match format.                                                                                                                |
| Competition rules and registration requirements are incomplete  | Organizer decisions supplied in Phase 9.2.1 confirm fee, capacity, selected roster facts, and common documents, but leave other details open.                 | Registration remains fail-closed. Finalist selection is disabled and is never interpreted as a quota.                                                                          |
| Internal operational information appears in the source document | Proposal contains operational run sheets and promotion/contact/platform notes.                                                                                | Excluded from website content and database seed data. No meeting links or private organizer notes were exposed.                                                                |

No ambiguous value was silently used to open participant registration or administrator review actions.

Phase 9.2.1 owner decisions supersede the earlier unresolved fee/capacity/game-title findings where explicitly stated. Remaining launch blockers are listed in `REGISTRATION_ACTIVATION_CHECKLIST.md`.

# Phase 9.2.1 confirmations and remaining discrepancies

Owner decisions now resolve: free registration (IDR 0), unlimited registration capacity, website replacement of Google Forms, Hackathon/Band finalist limits of 10, Clash title (Mobile Legends: Bang Bang), Clash main roster five including captain, and one substitute maximum. Finalist limits do not cap entries.

Still pending: exact registration opening and closing hours; substitute necessity and document rules; whether Clash server/zone ID is required; final Pakta Integritas and AI Usage Log templates/attachment structure; privacy/consent/retention decisions; and any unapproved judging details. The approved Grand Design presentation establishes FLAGHUNT at three, PLAITHON at four to five, CLASH at five and SONIC at three to eight people per team. The application keeps registration and finalist selection disabled while launch decisions remain unresolved.

The database currently contains no Google Forms URLs. The application does not fetch, delete, or migrate Google Forms responses. See `GOOGLE_FORMS_REPLACEMENT_PLAN.md`.
