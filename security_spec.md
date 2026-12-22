# YuBooks Security Specification

## Data Invariants
1. Every document under `/users/{userId}/...` belongs strictly to `userId` and requires `request.auth != null`, `request.auth.uid == userId`, and `request.auth.token.email_verified == true`.
2. PII (`email`) is strictly isolated in `/users/{userId}/private/profile` with owner-only `get`, `create`, `update`, and `delete`. No blanket reads or collection listings are allowed on private docs.
3. All `ownerId` and `bookId` fields are immutable on update and must match the path variables and `request.auth.uid`.
4. All string, number, and array fields obey strict volumetric limits matching `firebase-blueprint.json`.
5. All `createdAt` fields must equal `request.time` on create and remain immutable on update; all `updatedAt` fields must equal `request.time` on create and update.
6. Every `allow list` on `/users/{userId}/books` explicitly enforces `resource.data.ownerId == request.auth.uid`.
7. No shadow/ghost fields are allowed on create (`keys().hasAll` + `keys().hasOnly`) or update (`affectedKeys().hasOnly`).

## Dirty Dozen Adversarial Payloads
1. Unauthenticated read on `/users/u1/private/profile` -> `PERMISSION_DENIED`.
2. Cross-user read on `/users/u2/private/profile` as `u1` -> `PERMISSION_DENIED`.
3. Unverified email (`email_verified: false`) create on `/users/u1/private/profile` -> `PERMISSION_DENIED`.
4. Identity spoofing: `ownerId: "victim"` on create in `/users/u1/books/b1` -> `PERMISSION_DENIED`.
5. Shadow field: `{ ..., isAdmin: true }` on create in `/users/u1/private/profile` -> `PERMISSION_DENIED`.
6. Shadow update: `{ name: "New", role: "admin" }` on update in `/users/u1/private/profile` -> `PERMISSION_DENIED`.
7. Client-forged timestamp: `updatedAt: "2020-01-01T00:00:00Z"` instead of `request.time` -> `PERMISSION_DENIED`.
8. Oversized ID poisoning: `bookId` with 200 chars or spaces/slashes -> `PERMISSION_DENIED`.
9. Value poisoning: `progress: 999` or `title: "a".repeat(500)` on book update -> `PERMISSION_DENIED`.
10. Unbounded array poisoning: `bookmarks` with 600 items or `bookmarks: ["not-an-int"]` -> `PERMISSION_DENIED`.
11. Immutable field tampering: changing `createdAt` or `ownerId` on update -> `PERMISSION_DENIED`.
12. Cross-user query scraping: `list` on `/users/u2/books` as `u1` -> `PERMISSION_DENIED`.
