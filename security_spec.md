# Security Specification — BitXanh 12

## 1. Data Invariants
1. A student can never create or update their own `users/{uid}` document with `role: "teacher"`. Only the bootstrapped administrator email (`lethanhngoc5129@gmail.com` with `email_verified == true`) or an existing `teachers/{uid}` document grants teacher privileges.
2. `users/{uid}` holds PII (`email`) and is readable only by the owner or a verified teacher. Public ranking data lives in `leaderboard/{uid}` with zero email/PII fields.
3. Exam answer keys (`/exams/{examId}/answerKeys/{keyId}`) and `exam`-scoped questions are strictly teacher-only; students only receive sanitized questions without `correctIndex` or `explanation` during an active exam.
4. Once an `examAttempts/{attemptId}` document reaches terminal state `status == "submitted"`, non-teacher users cannot modify or resubmit it.
5. All IDs are validated by `^[a-zA-Z0-9_\-]+$` (<= 128 chars) and all strings/lists have explicit size caps.

## 2. The "Dirty Dozen" Payloads (All Must Be Denied)
1. Student self-registers `/users/stu1` with `{ role: "teacher", email: "s@ex.com" }` -> DENIED.
2. Student updates `/users/stu1` adding `{ role: "teacher" }` -> DENIED.
3. Student writes `/teachers/stu1` -> DENIED.
4. Student reads `/users/otherStudent` (PII leak) -> DENIED.
5. Student reads `/exams/exam1/answerKeys/main` (answer key leak) -> DENIED.
6. Student creates `/questions/q1` -> DENIED.
7. Student deletes `/examRooms/room1` -> DENIED.
8. Unverified spoofed email updates `/questions/q1` with `email: "lethanhngoc5129@gmail.com", email_verified: false` -> DENIED.
9. Student modifies `/examAttempts/att1` after `status: "submitted"` -> DENIED.
10. Student reads `/examAttempts/otherStudentAttempt` -> DENIED.
11. Student injects shadow field `{ isVerified: true }` into `/learningProgress/stu1` -> DENIED.
12. Student injects 10KB string into `/leaderboard/stu1.displayName` -> DENIED.
