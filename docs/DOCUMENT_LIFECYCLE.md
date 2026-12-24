# Document Lifecycle

Upload state, malware inspection state, and administrator review state are separate:

| Dimension           | Values                                                                                | Meaning                                                                                   |
| ------------------- | ------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------- |
| Upload              | `uploaded`, `failed`, `removed`                                                       | Transport and current document-record lifecycle                                           |
| Security inspection | `pending`, `unavailable`, `failed`, `clean`, `quarantined`                            | Result from the scanner adapter; only scanner `clean` permits preview/download/submission |
| Admin review        | `pending`, `accepted`, `rejected`                                                     | Human review of a scanner-cleared document; does not change registration status           |
| Upload session      | `initiated`, `uploading`, `finalizing`, `completed`, `cancelled`, `expired`, `failed` | Resumable transfer state                                                                  |

New documents are recorded as uploaded with the scanner's explicit result. The installed adapter is currently unavailable, so files remain quarantined and are not previewable/downloadable. Replacement records the prior checksum, MIME, size, actor, and time before updating the current document; old content is deleted after commit. Removal retains metadata and marks the record removed while deleting its content. Retention of participant document records/files requires organizer policy.

An expired-upload cleanup Artisan command runs in dry-run mode unless `--execute` is given. It acts only on expired resumable sessions and their chunks. It is not a participant-record/document retention or deletion tool.
