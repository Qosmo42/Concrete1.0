# Official Event Information — PLAI COLLECTIVA 2027

## Sources

- Timeline V2 spreadsheet: https://docs.google.com/spreadsheets/d/15iQrMEwx-EZsSFfHD5XahoAV8pAhDsJqs0-za-JzThk/edit?gid=925784899#gid=925784899
- Referenced event proposal: https://docs.google.com/document/d/1dsm6tmzOkEf0uxqoRMUJVJM8218znPnrTKsd_MCnC7A/edit
- Approved Grand Design PLAI Collectiva 2027 presentation (private storage, `storage/app/private/official-sources/`): authoritative for the four competition days.
- Operator's final official timeline and explicit PLAITHON technical meeting confirmation in this release session (2026-12-13) supersede conflicting older meeting-room and hour claims.

The spreadsheet's `Timeline Kegiatan` tab identifies Asia/Jakarta as its timezone. The referenced proposal was inspected before use. Internal run-of-show details, promotion plans, contact details, and private meeting information are not included in public event data.

## Confirmed information

| Competition   | Category and information                                                                       | Technical meeting                                           | Competition date |
| ------------- | ---------------------------------------------------------------------------------------------- | ----------------------------------------------------------- | ---------------- |
| PLAI FLAGHUNT | Capture The Flag (CTF); participants bring their own devices                                   | 13 January 2027, offline                                    | 14 January 2027  |
| PLAI CLASH    | E-Sport; Mobile Legends: Bang Bang; match/tournament format not confirmed                      | 12 January 2027, online; room and hour unconfirmed          | 16 January 2027  |
| PLAITHON      | Hackathon; proposal submission, top 10 teams advance to pitching                               | 12 January 2027, online; explicitly reconfirmed by operator | 15 January 2027  |
| PLAI SONIC    | Band; initial video recording may be made at BMD Music or independently; top 10 teams selected | 12 January 2027, online; room and hour unconfirmed          | 17 January 2027  |

Event timeline: registration opens 10 December 2026 at 00:00 WIB inclusive and closes 10 January 2027 at 00:00 WIB exclusive. The Hackathon webinar is 7 January and open to the public; ten finalists each for PLAITHON and PLAI SONIC are announced 11 January. Online technical meetings for PLAITHON, PLAI CLASH and PLAI SONIC are 12 January. The offline PLAI FLAGHUNT meeting with laptop handover and warming up is 13 January. Opening and PLAI FLAGHUNT are 14 January (day 1); PLAITHON presentation and demo are 15 January (day 2); PLAI CLASH main round is 16 January in the auditorium (day 3); ten PLAI SONIC finalists perform and awards are presented 17 January (day 4). The latest operator timeline omitted PLAITHON from the online meeting row; the operator explicitly confirmed that its 12 January meeting remains official.

No event or meeting hours other than registration boundaries are approved for publication. Date-only events use midnight as a storage convention; public UI and ICS export display them as all-day dates. Older internal proposed hours and room numbers are not published.

The intended audience is SMA, SMK, MA, and equivalent-level students. The owner has confirmed registration is free (IDR 0) and capacity is unlimited. Privacy, consent, retention and operational launch requirements remain pending.

SMP remains readable in historical records, while new participant input accepts SMA, SMK, MA, and equivalent.

## Publication and data handling

`OfficialEventInformationSeeder` creates a 2027 event, four competitions, and timeline records with `draft` publication statuses. `CompetitionBusinessRulesSeeder` adds owner-approved fee/quota/finalist/roster facts and requirement metadata idempotently. Neither seeder publishes content or enables participant registration or finalist selection. Public pages and the ICS calendar use the existing publication scopes. Production synchronization requires a target-specific dry-run, protected authorization, backup/restore evidence, and separate operator approval.

The registration opening date is an event timeline item, not authorization to activate website registration. Top-10 finalist selection is not a registration quota. Competition-specific schedules are linked to their competition; general event dates are event-wide. Each timeline `sync_key` remains stable; administrator edits change the public calendar and prevent silent official-sync overwrite.

## Pending organizer decisions

Confirm remaining competition requirements and templates, privacy and terms texts, lawful child-data consent, lifecycle retention/deletion, official contact channels, and any additional hours or meeting links before publication. Registration date and hour boundaries are approved.

# Phase 9.2.1 owner-approved 2027 configuration

The owner confirms IDR 0 fees, unlimited registration capacity, website replacement of Google Forms, a 10-team finalist limit for PLAITHON and PLAISONIC, and the per-competition maximums documented in `COMPETITION_REQUIREMENTS.md`. PLAI CLASH is Mobile Legends: Bang Bang; its main roster maximum of five includes the captain, with at most one substitute. One teacher advisor is recorded separately for each competition.

The technical upload sizes and MIME defaults in the requirements document are implementation defaults, not organizer-published rules. Draft event/competition records remain unpublished. Registration remains closed pending privacy, child-data consent, and operational activation decisions, despite the approved opening and closing timestamps.
