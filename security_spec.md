# Modern Travel — Firestore Security Specification

## 1. Data Invariants
1. A user profile (`users/{userId}`) contains private PII (`email`) and may only be read, created, or updated by its verified owner (`request.auth.uid == userId`). Blanket `users` listing is forbidden.
2. Saved favorites (`users/{userId}/favorites/{propertyId}`), bookings (`users/{userId}/bookings/{propertyId}`), and helpful votes (`users/{userId}/helpful/{reviewId}`) are strictly owner-scoped and require the parent `users/{userId}` document to match `request.auth.uid`.
3. Public guest reviews (`reviews/{reviewId}`) contain zero PII (no email, phone, or address) and no base64 binary blobs.
4. A review may only be created with `verifiedStay: true` if a matching reservation exists at `users/{request.auth.uid}/bookings/{propertyId}`.
5. All document IDs match `^[a-zA-Z0-9_\-]+$` (`<= 128` chars), all strings enforce explicit `.size()` bounds, all writes enforce exact `hasAll` + `hasOnly` (on create) or `affectedKeys().hasOnly(...)` (on update), and all timestamps equal `request.time`.
6. Owner fields (`uid`, `ownerId`, `authorUid`) and `createdAt` are immutable after creation.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return `PERMISSION_DENIED`)
1. **Unauthenticated profile read**: GET `/users/alice` with `auth = null`.
2. **Cross-user PII peek**: GET `/users/alice` with `auth = { uid: 'bob', email_verified: true }`.
3. **Unverified email write**: CREATE `/users/alice` with `auth = { uid: 'alice', email_verified: false }`.
4. **Shadow field on profile**: CREATE `/users/alice` with extra ghost field `isAdmin: true`.
5. **Identity spoofing on booking**: CREATE `/users/alice/bookings/villa-1` with `ownerId: 'bob'`.
6. **Negative / forged booking price**: CREATE `/users/alice/bookings/villa-1` with `totalUsd: -500`.
7. **Forged client timestamp**: CREATE `/users/alice/favorites/villa-1` with `createdAt: '2020-01-01T00:00:00Z'` instead of `request.time`.
8. **Fake Verified Stay badge**: CREATE `/reviews/rev-fake` with `verifiedStay: true` when no `/users/{uid}/bookings/{propertyId}` doc exists.
9. **Spoofed review author**: CREATE `/reviews/rev-spoof` with `authorUid: 'someone-else'`.
10. **Oversized comment poisoning**: CREATE `/reviews/rev-huge` with `comment` length `> 2000` chars.
11. **ID poisoning attack**: CREATE `/reviews/${'a'.repeat(200)}` (exceeds 128-char ID guard).
12. **Review hijacking / mutation**: UPDATE `/reviews/rev-alice` with `auth = bob` attempting to edit `comment` or `rating`.
