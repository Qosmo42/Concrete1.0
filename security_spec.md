# Security Specification — STAR VISION Persistent Firestore Rules

## 1. Core Data Invariants
1. All persistent contest state lives in Firestore under `config/main`; only verified administrators can modify it.
2. PII (`email`) is strictly isolated in `/usersPrivate/{uid}` and readable only by the owner or an admin. Public user records in `/usersPublic/{uid}` contain no emails.
3. Users signing in with Google can only create their own `/usersPublic/{uid}` profile with `role: 'participant'`, `active: true`, `assignedCountryIds: []`, and `notes: ''`. Self-escalation to `curator`, `jury`, or `admin` is forbidden.
4. Bootstrapped administrator email `tarastisivnickij87@gmail.com` requires `request.auth.token.email_verified == true`.
5. Complaints in `/complaints/{id}` can be created by verified signed-in users with `status: 'new'` and `adminReply: ''`. Authors can read/list only their own complaints (`resource.data.authorId == request.auth.uid`); only admins can list all complaints or update `status`/`adminReply`.
6. Chat messages in `/chatRooms/{roomId}/messages/{messageId}` enforce parent room scope via `get()` (staff room restricted to `admin`/`curator`/`jury`), are immutable once created, and atomically update the parent room's `lastMessageAt` and `messageCount` via `getAfter()`.
7. Jury votes in `/juryVotes/{fromCountryId}` require the voter to be assigned to `fromCountryId` (or admin), lock automatically on submit (`locked == true`), and cannot be overwritten while locked unless unlocked by an admin.
8. Televotes in `/teleVotes/{voteId}` require an atomic batch update marking `/votingCodes/{code}` as `used: true` via `getAfter()`.
9. Every `allow list` rule enforces explicit `resource.data` predicates rather than delegating filtering to the client.
10. Every string field checks `.size()` bounds matching `firebase-blueprint.json`; every write uses a standalone `isValid[Entity]()` helper; IDs match `^[a-zA-Z0-9_\-]+$`.

## 2. The "Dirty Dozen" Attack Payloads (All Must Fail with PERMISSION_DENIED)
1. **Privilege escalation on profile create**: `{ "uid": "u1", "displayName": "Hacker", "nickname": "H", "role": "admin", "assignedCountryIds": [], "active": true, "notes": "" }` -> DENIED.
2. **Role tampering on profile update**: Update `/usersPublic/u1` changing `role` from `"participant"` to `"curator"` as non-admin -> DENIED.
3. **Ghost / shadow field injection**: Create complaint with extra field `"isVerified": true` -> DENIED.
4. **Email spoofing without verification**: Request with `email: "tarastisivnickij87@gmail.com"`, `email_verified: false` -> DENIED.
5. **Cross-user PII read**: `get /usersPrivate/otherUid` as non-admin signed-in user -> DENIED.
6. **Cross-user complaint snooping**: `list /complaints` without `authorId == request.auth.uid` as participant -> DENIED.
7. **Complaint self-resolution**: Participant updates own complaint `status: "resolved"` and `adminReply: "Approved"` -> DENIED.
8. **Staff chat intrusion**: Participant reads or posts in `/chatRooms/staff/messages` -> DENIED.
9. **Chat message without atomic room counter update**: Create message without updating parent `chatRooms/{roomId}.lastMessageAt` -> DENIED.
10. **Forged chat timestamp**: Create chat message with client `createdAt` instead of `request.time` -> DENIED.
11. **Double televote reuse**: Create `/teleVotes/v2` referencing an already-used `/votingCodes/SV09-XXXX` -> DENIED.
12. **ID poisoning / oversized string**: Create document with 1500-char ID or 10000-char `message` body -> DENIED.
