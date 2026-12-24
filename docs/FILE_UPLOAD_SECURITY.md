# File Upload Security

- Use private, non-served local storage through `PrivateDocumentStorage`; no public URLs or direct file paths are serialized.
- Check registration ownership/editable state, requirement competition scope, member scope, server-side MIME, extension, file signature, non-empty file, size, and SHA-256.
- Reject filenames containing path components/control characters and suspicious executable double extensions. Generate UUID storage names.
- Keep new files in `.quarantine` unless an approved malware scanner returns `clean`. Scanner states are `pending`, `unavailable`, `failed`, `clean`, and `quarantined`; checksum/signature checks do not change scanner state.
- Participant downloads and admin preview/download require `clean` and `uploaded`, scoped ownership, and private/no-store headers. Admin routes additionally require verified admin and confirmed 2FA and log successful sensitive access.
- Do not log file contents, NISN/NIP, storage paths, or raw request data. Upload session reservation is bounded to three sessions and 500 MiB per account; all mutation endpoints are throttled and CSRF protected.
- Technical validation is not malware detection. ClamAV is unavailable here; production document collection must remain blocked until a scanner integration and operational response are approved.
