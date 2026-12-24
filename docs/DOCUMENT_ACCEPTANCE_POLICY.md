# Document Acceptance Policy — Draft for Operator Approval

**Status: DRAFT_PENDING_OPERATOR_APPROVAL.** This proposal is not an approved organizer requirement and does not change current competition requirement records or enable registration.

## Proposed acceptance rules

Accept a document only after the configured requirement, extension/MIME/signature/size checks, structural inspection when applicable, checksum verification and explicit successful malware scan all complete. Keep every non-clean or incomplete result private and unavailable for normal preview/download.

Proposed reject conditions:

- Encrypted or password-protected PDFs.
- Malformed, corrupted, unsupported or uninspectable documents.
- PDFs containing embedded attachments.
- Prohibited active PDF content, once a reliable application check has been approved and implemented. Current code does **not** demonstrate comprehensive active-content detection.
- Invalid MIME/signature/extension, checksum mismatch, malware-positive result, or configured size limit exceeded.
- Scanner unavailable, timed out, returned malformed output, exceeded a scan limit, or otherwise did not explicitly report a completed clean scan. Temporary infrastructure failures may be retried in a bounded manner; they must never be interpreted as clean.

## Capability and residual limitations

The current application validates PDFs with Poppler `pdfinfo` and `pdfdetach`, rejecting parser errors, encryption and embedded-file listings. ClamAV scans using a bounded streamed `INSTREAM`; timeout, limit exhaustion, scanner errors and unavailable status remain non-clean. The currently tested ClamAV parser returned `OK` for a PDF containing visible EICAR text. An embedded EICAR attachment was also not caught while scanning the containing PDF, although scanning the extracted attachment detected it. The current structural validator rejects embedded attachments before scanning, but this is not proof of comprehensive PDF content inspection.

A clean ClamAV result is one security control; it does not guarantee a document is free of all malicious content. Arbitrary active content and parser differentials remain residual risks. Do not broaden file acceptance or interpret partial/unsupported inspection as clean without explicit operator policy and evidence.

## Decision required

Operator/security owner must approve, amend or reject this policy before production document collection. Any added parser or format restriction that changes requirements must be separately reviewed. Public registration remains disabled pending this and the independent organizer/privacy decisions.
