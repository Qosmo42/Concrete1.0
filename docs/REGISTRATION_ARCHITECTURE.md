# Registration Architecture

## Modules

- `Competition` owns typed registration configuration, dates, explicit quota policy, finalist limit metadata, and activation state.
- `CompetitionRequirement` owns per-competition document scope, MIME allowlist, required flag, and technical maximum size.
- `Registration` owns the account, team/contact/school identity, opaque code, current status, and review state.
- `RegistrationMember` stores leader, main-roster member, substitute, and advisor records. Student/advisor/game identifiers are strings; instrument roles are a JSON array.
- `RegistrationDocument` stores metadata and a private storage path. Files stay on the `participant-private` disk.
- `RegistrationUploadSession` and `RegistrationUploadChunk` hold owner-scoped, expiring resumable transfers in private staging. `RegistrationDocumentVersion` retains replacement metadata without retaining old file content.
- `RegistrationStatusHistory` records actual status transitions and only explicitly participant-visible notes.
- `AdminAudit` records administrative mutations and private document access.

## Workflow

`RegistrationAvailability` gates the public CTA, draft start/edit, document operations, and submit. `StartRegistration` locks the competition and creates/resumes an owner-scoped draft. Participant controllers authorize each nested record. `SubmitRegistration` locks competition then registration, validates status and configuration, validates identity/roster and required document scopes, updates status, and writes history transactionally. Notification dispatch is post-commit.

Administrator review locks the competition before registration, accepts only submitted registrations, verifies null quota under the explicit unlimited policy, records the status transition and audit row transactionally, and preserves the registration code. Revision additionally requires a configured unexpired deadline. Rejection reason remains internal; revision instructions are the only participant-visible review note.

Document uploads use `RegistrationDocumentManager` for ordinary and chunk-finalized files. Content/signature/extension/size validation, server SHA-256, explicit scanner state, private quarantine, replacement history, and post-commit old-file cleanup are centralized. A document is considered complete for submission only when it is uploaded and scanner-clean. Admin document preview/review is separate from registration status review and remains inaccessible until a scanner reports clean.

## Roster counting

Only leader and main-roster members count against `maximum_members`; advisors and substitutes are separate. Clash is configured with captain/leader included in its five-player main roster. For PLAITHON and FLAGHUNT, the inclusion flag is null and backend activation readiness remains false until the organizer decides. Band maximum remains null and no arbitrary maximum is created.

## Activation

Registration is deliberately closed. The 2027 idempotent seeder sets approved facts only and does not publish the event, set dates, approve privacy/consent, enable registration, or enable finalist selection. The availability resolver also blocks registrations requiring documents while the malware scanner is unavailable. Organizer decisions must be configured through authorized admin workflows before a separately authorized activation can be implemented.
