# Concurrency Testing and Transaction Strategy

## Existing critical paths

Participant submission and draft/member/document operations use PostgreSQL transactions and lock the competition/event state and registration rows before rechecking ownership, status, and the centralized availability resolver. Registration codes are generated as opaque random values and protected by a database unique constraint. Database foreign keys/check constraints protect event/competition/member/document relationships.

The owner approved unlimited capacity in Phase 9.2.1, so there is no finite quota allocation/release path. Registration availability remains closed by other unresolved gates, and duplicate policy still must be explicitly configured. Admin approve/reject is permitted only for submitted records under an explicit unlimited/null quota policy; revision requires a configured deadline. PostgreSQL concurrency behavior for these paths was not exercised in this environment.

## Actual verification

No real multi-connection or multi-process PostgreSQL concurrency test was executed in this audit environment. PostgreSQL refused connections to both `plai_collectiva` and `plai_collectiva_test`. Sequential feature tests do not establish race safety. Admin mutations affecting quota are intentionally disabled; capacity integrity must not be claimed for real registrations.

## Required local scenarios

After organizer policy is approved and a separate isolated test database is available, use independent PostgreSQL connections/processes and barriers to test:

1. Two submissions competing for the last quota slot.
2. Repeated/concurrent submission of one registration.
3. Concurrent duplicate draft creation under the approved account policy.
4. Two administrators reviewing one submitted registration.
5. Quota change versus participant submission.
6. Document update versus submission.
7. Revision resubmission versus review.

Assert final database rows and capacity, not only HTTP responses. Keep one documented lock order across competition/event, registration, members, and documents. Avoid running migrations/resets against development data. No concurrent result is claimed until these tests run against PostgreSQL.

## Task B continuation

On the isolated `plai_collectiva_test` database, two independent psql sessions targeted the same synthetic PLAITHON competition. One held `SELECT ... FOR UPDATE`; the other received `could not obtain lock on row in relation "competitions"` using `FOR UPDATE NOWAIT`. Both transactions ended without modifying the row. This verifies the PostgreSQL row lock only, not concurrent end-to-end registration creation, roster edits, submission, administrator updates, rollback or deadlock freedom. Those tests remain required before non-test synchronization.

## Task B.3 audit and actual lock-barrier check

Registration creation locks competition before user draft checks; member mutations, identity edits, submission, and admin status review lock competition before registration. Event sync locks edition advisory key, event, competitions by ID, registrations by ID, then timelines by ID and checks the plan again. Admin competition mutations lock competition. Admin event changes lock event. Timeline creation now locks the event, and timeline changes lock old and new events in ID order before the timeline. Document review and upload lifecycle have additional paths with their own locks; their complete interaction and all deadlock paths have not been verified. No application withdrawal handler was found; withdrawn remains a status value.

A separate PostgreSQL connection held the synthetic 2027 event row in `plai_collectiva_test`; an actual `app:sync-event-information --apply` process was observed waiting on a database lock via `pg_stat_activity`. The holder committed a synthetic event description update before release. The synchronization process exited nonzero with `Plan changed after review`, event remained draft, zero competitions became registration-enabled, and zero successful synchronization audits were written. The barrier was lock-state observation with a bounded timeout, not a fixed-delay assertion. The competing writer was SQL, not an admin HTTP request. The remaining requested end-to-end concurrency scenarios, inverse ordering, and deadlock recovery tests are unverified.

## Isolated migration rehearsal concurrency

On the explicitly provisioned `plai_collectiva_migration_rehearsal` PostgreSQL database, two actual synchronization CLI processes were held behind a PostgreSQL event-row lock and observed waiting through `pg_stat_activity`. After release, one completed and the other rejected the stale plan; PLAITHON minimum was 4 and registration remained disabled. A second lock-barrier experiment ran the actual synchronization CLI and authorized `SaveDraftPublicContent` action in separate PHP processes. Both completed in serialized order, the admin draft cleared the public fingerprint, registration remained disabled and one draft-content audit was recorded. These are finite scenarios; concurrent registration creation, roster modification, submission, admin HTTP changes, opposite orderings and deadlock handling remain unverified.

## Task B.3 closure continuation

All experiments used separate application processes and a committed synthetic fixture in `plai_collectiva_test`. A control connection held the competition row; process lock waiting was observed via `pg_stat_activity` with a bounded deadline before release. No sleep alone determined the ordering.

| Operation A | Operation B | Result | Remaining qualification |
| --- | --- | --- | --- |
| Synchronization | `StartRegistration::handle` | Both waited; in sync-first ordering both completed, leaving one draft and one leader. | Synthetic fixture only. |
| `StartRegistration::handle` | Synchronization | Both waited; registration completed, synchronization rejected the stale plan, leaving one draft and one leader. | Synthetic fixture only. |
| `SubmitRegistration::handle` | Same submission | Both waited; one submitted, the other received ValidationException; one submitted status-history row remained. | Synthetic fixture only. |
| Synchronization | Synchronization | Previously observed one success and one stale-plan rejection. | Rehearsal evidence in task-b3-lock-check.txt. |
| Synchronization | `SaveDraftPublicContent::handle` | Previously observed serialized completion with unpublished fingerprint and audit. | Only observed ordering; no editor HTTP route exists. |
| Synchronization | Member create, update, delete | Not executed. | HTTP-level contention and inverse ordering remain required. |
| Synchronization | Registration submission | Not executed. | Actual sync-vs-submission ordering remains required. |
| Synchronization | Admin competition, event and timeline HTTP changes | Not executed. | Real admin HTTP paths and inverse ordering remain required. |
| Concurrent roster modifications | Concurrent roster modifications | Not executed. | HTTP-level test remains required. |

These finite experiments do not establish universal deadlock freedom. Upload session finalization acquires an upload-session lock before the nested document manager acquires competition and registration locks; this interaction requires dedicated analysis and tests before broader concurrency claims.

### Additional actual application service races

With committed synthetic fixtures in `plai_collectiva_test`, a third PostgreSQL connection held the competition row. Both competing PHP application processes were observed waiting via `pg_stat_activity` before the barrier was released. Actual synchronization versus `StartRegistration` was tested in two orderings. Sync-first completed both operations with one draft and one leader. Registration-first completed the registration and rejected synchronization as stale, again leaving one draft and one leader. Two concurrent `SubmitRegistration` calls resulted in one submission and one ValidationException, with one submitted status-history record. The published and enabled event/competition used for these scenarios existed only in the isolated test database.

The following requested scenarios remain unverified: synchronization against member create/update/delete HTTP paths, actual sync versus submission, admin competition/event/timeline HTTP changes, concurrent roster changes, lock-release following failure under independent contention, and bounded deadlock recovery. Earlier sync/sync and sync/draft-content action experiments remain documented above. The existing audit-failure test was extended to check rollback of event, timeline, competition, JSON content and a draft registration; it is a sequential injected failure rather than a deadlock test.

### HTTP application race continuation

A dedicated loopback-only Laravel server with multiple workers used `plai_collectiva_test`, synthetic users and registration-enabled synthetic fixture only. A separate PostgreSQL connection held the target competition or event row. Both competing requests were observed in PostgreSQL lock wait before release; each HTTP request used the actual authenticated route and the admin routes used an admin with confirmed 2FA.

| Competing operations | Observed outcome | Invariant |
| --- | --- | --- |
| Sync versus member create HTTP | Both waited; HTTP 302, sync rejected stale plan | Member created once |
| Sync versus member update HTTP | Both waited; HTTP 302, sync completed | Updated member retained |
| Sync versus member delete HTTP | Both waited; HTTP 302, sync rejected stale plan | One leader and no extra member remained |
| Sync versus participant submit HTTP | Both waited; HTTP 302, sync rejected stale plan | Submitted status and one submission-history entry |
| Sync versus admin competition update HTTP | Both waited; HTTP 302, sync rejected stale plan | One competition audit |
| Sync versus admin event update HTTP | Both waited; HTTP 302, sync rejected stale plan | One event audit |
| Sync versus admin timeline create HTTP | Both waited; HTTP 302, sync rejected stale plan | One unrelated manual timeline retained |
| Two concurrent member-create HTTP requests | Both waited; both returned 302 | One leader and two members remained |
| Two concurrent submit service calls | Both waited; one submitted, one ValidationException | One submitted status-history entry |

Each race reports its observed ordering, not exhaustive inverse ordering. Two sync processes, the draft-content service and registration creation races were recorded earlier. An additional actual StartRegistration call under a held competition lock with PostgreSQL lock_timeout of one second returned SQLSTATE 55P03 and left zero registrations; after the holder rolled back a new NOWAIT row lock succeeded. No universal deadlock-freedom conclusion follows.
