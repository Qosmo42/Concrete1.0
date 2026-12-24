# CodeBuddy Firestore Security Specification

## 1. Roles & Trust Boundaries
- **Unauthenticated Guest**: Can browse the Login portal, use CodeBuddy locally in Guest Learner mode, and read admin-published `curated_samples`. Cannot read `/users`, `/admins`, or `/snippets`, and cannot write to Firestore.
- **Authenticated User (`role: 'user'`)**: Must have `request.auth != null && request.auth.token.email_verified == true` for writes. Can create/read/update their own `/users/{uid}` (strictly locked to `role: 'user'` unless `isAdmin()`), read/write `/users/{uid}/private/contact`, and create/read/update/delete `/snippets/{snippetId}` where `ownerId == request.auth.uid`.
- **Administrator (`isAdmin()`)**: Either the bootstrapped admin (`guddetivishnuvardhanreddy2@gmail.com` with `email_verified == true`) or a user with a document at `/admins/{request.auth.uid}`. Can list/read `/users`, `/users/*/private/*`, `/admins`, and `/snippets`, manage `/admins/{userId}` grants/revocations, update user profile roles, delete abusive snippets, and create/update/delete `/curated_samples`.

## 2. Security Invariants
1. **Default Deny**: `match /{document=**} { allow read, write: if false; }` sits first.
2. **Privilege Escalation Prevention**: A regular user cannot create or update `/users/{uid}` with `role == 'admin'`, nor create/modify `/admins/{uid}`.
3. **PII Isolation**: Email addresses live only in `/users/{userId}/private/{docId}` and `/admins/{userId}`, never in listable public collections. `/users` `list` is restricted to `isAdmin()`.
4. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, `createdBy`, and `createdAt` cannot be modified after creation; `createdAt` and `updatedAt` must equal `request.time`.
5. **Bounded Payloads**: Every string field enforces `.size()` limits, integers enforce min/max bounds, and enums (`language`, `category`, `role`) are strictly validated.
6. **Path ID Hygiene**: Single-document operations validate `isValidId(id)` (`^[a-zA-Z0-9_-]{1,128}$`).

## 3. Dirty Dozen Attack Vectors Prevented
1. Unauthenticated write to `/snippets` or `/users` -> Denied (`isEmailVerified()`).
2. Unverified email account write -> Denied (`email_verified == true`).
3. Self-promotion by creating `/users/{uid}` with `role: 'admin'` -> Denied (`role == 'user'` unless `isAdmin()`).
4. Self-promotion by creating `/admins/{uid}` -> Denied (`isAdmin()` required).
5. Cross-user snippet hijacking via `ownerId` spoofing -> Denied (`request.resource.data.ownerId == request.auth.uid` + immutable).
6. Cross-user snippet read or delete -> Denied (`resource.data.ownerId == request.auth.uid || isAdmin()`).
7. Listing `/users` or `/users/*/private` as a regular user -> Denied (`isAdmin()` on `/users` list, `isOwner || isAdmin()` on private).
8. Oversized code payload DoS (>25,000 chars) -> Denied (`code.size() <= 25000`).
9. Unexpected extra fields injected into documents -> Denied (`keys().hasOnly(...)`).
10. Backdated/forged `createdAt` or `updatedAt` -> Denied (`== request.time`).
11. Path traversal / malformed doc ID -> Denied (`isValidId(id)`).
12. Regular user publishing/deleting `/curated_samples` -> Denied (`isAdmin()` required).
