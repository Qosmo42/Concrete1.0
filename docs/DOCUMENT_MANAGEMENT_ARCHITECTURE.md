# Document Management Architecture

The implementation extends `CompetitionRequirement`, `RegistrationDocument`, and existing registration/member relations; it does not add a duplicate registration system. Requirement groups use `group_key`, `group_option`, and `group_part`. For PLAITHON, `hackathon_integrity` accepts either the combined PDF or both separate parts. Existing separate requirements remain configured; an optional combined row is seeded idempotently. The seeder does not publish or activate competition registration.

`RegistrationDocumentManager` is the common finalization path for ordinary and chunked upload. It validates source bytes, calculates SHA-256, obtains an explicit scanner status, writes to private quarantine unless clean, locks competition and registration, rechecks ownership/editability/availability, and records replacement metadata. Physical cleanup of replaced files runs after commit.

`RegistrationUploadSessionController` owns resumable session creation, bounded per-account reservation, ownership checks, serialized chunk acceptance, same-content idempotent retries, resume metadata, streaming assembly, final size/hash verification, and idempotent finalization. Session and chunk rows are related to the correct registration, competition, requirement, member, and user; the database also enforces composite scope constraints.

Admin registration detail receives only explicit document metadata and authorized preview/download route URLs. The routes require the existing admin middleware and resource authorization. Admin preview is range-capable and audited. Document status review is separate from registration approval/rejection. Review and preview remain unavailable for scanner-unavailable/quarantined files.

`documents:cleanup-expired-uploads` is dry-run by default. It removes only expired sessions/chunks and their temporary directories when invoked with `--execute`; registration records and finalized documents are never deleted by this command.
