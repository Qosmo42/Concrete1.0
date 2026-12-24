# Google Forms Replacement Plan

## Owner decision

The owner approved the PLAI COLLECTIVA website as the replacement registration channel. Native website registration uses PostgreSQL records, the participant dashboard, private document storage, and role/ownership-authorized administrator review.

## Existing forms and response data

No original Google Forms URL or response export was found in the inspected project files. This document preserves traceability to the replacement decision; it does not guess URLs, claim a form was deleted, or assume response data is available. Keep original forms and their data unchanged until the organizer identifies them and authorizes a migration.

If historical responses are to be imported, handle that as a separate approved task: obtain a controlled export, document its lawful basis/consent, map fields with the organizer, normalize and mask identifiers, detect duplicate records, validate attachments, import only into an isolated staging database first, retain a reconciliation report without raw personal data, obtain owner review, and define deletion/retention. Do not import automatically.

## Activation

Public registration CTAs use the application's existing availability resolver. They will point to the native workflow only after each competition is explicitly activated and all launch gates in `REGISTRATION_ACTIVATION_CHECKLIST.md` are met. No Google Form fallback or automatic activation is introduced.
