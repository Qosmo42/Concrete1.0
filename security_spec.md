# AutoVista Motors — Firestore Security Specification

## Data Invariants
1. **PII Isolation**: `leads` and `bookings` contain customer email, phone, and name. Neither collection may ever be read, listed, updated, or deleted by unauthenticated or non-admin clients.
2. **Public Slot Locks Without PII**: `booked_slots` stores strictly `{ carId, date, slot, createdAt }` so any visitor can check live calendar availability without leaking customer contact data.
3. **Atomic Slot Locking**: Creating a `bookings/{bookingId}` document requires `existsAfter(/databases/$(database)/documents/booked_slots/$(incoming().slotKey))` so every booking synchronously locks its calendar slot in the same batch.
4. **Strict Schema & Bounds**: Every create and update enforces `hasAll` / `hasOnly`, string `.size()` bounds, regex ID hardening (`^[a-zA-Z0-9_\-]+$`), enum allowlists, and `request.time` timestamp validation.
5. **Verified Admin Gate**: Admin read/list/update/delete access requires `request.auth != null && request.auth.token.email_verified == true && (request.auth.token.email == 'mustafajamalshabqadar@gmail.com' || exists(/databases/$(database)/documents/admins/$(request.auth.uid)))`.

## Dirty Dozen Adversarial Payloads (Must All Be Denied)
1. Unauthenticated `list` on `/leads` (PII scraping attempt).
2. Unauthenticated `get` on `/bookings/TD-ABC123` (PII leak attempt).
3. Signed-in non-admin user with `email_verified: false` spoofing owner email on `/leads`.
4. Lead create with injected shadow field `{ ..., isAdmin: true }`.
5. Lead create with forged `createdAt` timestamp from the past instead of `request.time`.
6. Lead create with 5KB `notes` string exceeding `maxLength: 2000`.
7. Lead create with invalid `status: "Closed"` instead of forced initial `"New"`.
8. Booking create without matching atomic `booked_slots/{slotKey}` document in batch.
9. Booking create with invalid document ID containing spaces or `$` characters.
10. `booked_slots` create containing PII field `email` or `phone`.
11. Admin update on `bookings` attempting to modify immutable `createdAt` or `carId`.
12. Delete on `leads` or `bookings` by non-admin authenticated user.
