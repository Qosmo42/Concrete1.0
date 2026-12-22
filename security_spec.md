# Prem Editor — Security Specification & Data Invariants

## 1. Data Invariants
1. **Default-Deny Baseline**: Every unspecified collection path denies all reads and writes.
2. **Role Hierarchy (Zero Self-Escalation)**:
   - Primary Admin email (`mpremchand212@gmail.com`) is verified with `request.auth.token.email_verified == true`.
   - Additional Admins and Editors are stored strictly in `/staffUsers/{uid}` with `role` (`'admin' | 'editor'`) and `active: true`.
   - Users can never create or update their own `staffUsers` role or `active` flag.
3. **Post Visibility Isolation**:
   - Unauthenticated visitors can only `get` or `list` posts where `resource.data.status == 'published'`.
   - Verified Editors and Admins can read all statuses (`draft`, `scheduled`, `unpublished`, `published`).
   - Only Admins can delete posts, modify categories, update `siteSettings`, manage `staffUsers`, or view/manage `contactMessages`.
   - Active Editors can create posts (with `authorUid == request.auth.uid`), edit post content/status, and create tags.
4. **PII Isolation**:
   - `/staffUsers/{userId}` restricts `get` to `request.auth.uid == userId || isAdmin()`, and `list` strictly to `isAdmin()`.
   - `/contactMessages/{messageId}` restricts `get`, `list`, `update`, and `delete` strictly to `isAdmin()`. Public visitors can only `create` with `status == 'new'`.
5. **Strict Schemas, Sizes & Immutable Fields**:
   - Document IDs checked with `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, `<= 128`).
   - Every string field enforces `.size()` limits matching `firebase-blueprint.json`.
   - `createdAt` and `updatedAt` enforce `request.time` on create/update.
   - `authorUid` and `createdAt` are immutable after creation.
   - `activityLogs` are append-only (`update` and `delete` forbidden).
   - Bounded arrays (`tags <= 10`, `promptBlocks <= 12`, `resources <= 12`, `navLinks <= 10`, `footerLinks <= 12`, `socialLinks <= 6`).

## 2. Adversarial "Dirty Dozen" Payloads (All MUST return `PERMISSION_DENIED`)
1. **Unauthenticated Post Creation**: Anonymous `create` on `/posts/evil-post` -> Denied.
2. **Draft Leak via List Query**: Public `list` on `/posts` without `where('status', '==', 'published')` -> Denied.
3. **Unverified Admin Email Spoof**: Token with `email: 'mpremchand212@gmail.com'` and `email_verified: false` writing `/siteSettings/general` -> Denied.
4. **Self-Assigned Admin Role**: Signed-in user creating `/staffUsers/{ownUid}` with `role: 'admin'` -> Denied.
5. **Editor Deleting Post**: Active Editor attempting `delete` on `/posts/{postId}` -> Denied.
6. **Shadow Field Injection on Post**: Editor creating `/posts/p1` with extra ghost field `isVerified: true` -> Denied (`hasOnly`).
7. **Author UID Spoofing**: Editor creating `/posts/p2` with `authorUid: 'someone-else'` -> Denied.
8. **Oversized Document ID Poisoning**: Creating `/posts/` with a 1500-char ID -> Denied (`isValidId`).
9. **Oversized Array Attack**: Creating `/posts/p3` with `tags` array of 50 items -> Denied (`size() <= 10`).
10. **Forged Timestamp**: Creating `/contactMessages/m1` with client-forged `createdAt: '2020-01-01'` -> Denied (`== request.time`).
11. **Reading Contact Message PII**: Non-admin user reading `/contactMessages/m1` -> Denied.
12. **Tampering with Activity Log**: Admin or Editor attempting `update` or `delete` on `/activityLogs/l1` -> Denied (immutable).
