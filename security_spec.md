# Security Specification (`security_spec.md`)

## 1. Data Invariants
1. **UserProfile (`/users/{userId}`)**:
   - Only a verified authenticated user whose `request.auth.uid == userId` may read, create, or update their own institutional profile document.
   - `uid` inside the payload must strictly match `request.auth.uid` and `userId`.
   - `updatedAt` must equal `request.time`.
   - All string fields are strictly size-bounded according to `firebase-blueprint.json`.

2. **DiscrepancySubmission (`/users/{userId}/submissions/{submissionId}`)**:
   - Sub-collection scoped strictly under `/users/{userId}` where `request.auth.uid == userId`.
   - Parent user document `/users/{userId}` must exist (`exists(...)`) for relational Master Gate integrity.
   - `userId` in payload must match `request.auth.uid` and remain immutable across updates.

3. **ChatMessage (`/users/{userId}/chatMessages/{messageId}`)**:
   - Sub-collection scoped strictly under `/users/{userId}` where `request.auth.uid == userId`.
   - `userId` in payload must match `request.auth.uid`.
   - `createdAt` must equal `request.time` and messages are immutable once written.

## 2. The "Dirty Dozen" Payloads
1. **Shadow Field Injection on UserProfile**: `{ uid: "u1", ..., isAdmin: true }` -> Rejected by `hasOnly()`.
2. **Unverified Email Write**: Authenticated user with `email_verified: false` writing `/users/u1` -> Rejected by `isVerifiedUser()`.
3. **Cross-User PII Read**: User `u2` attempting `get` on `/users/u1` -> Rejected by `isOwner(userId)`.
4. **UID Spoofing in Payload**: User `u1` creating `/users/u1` with `data.uid = "u2"` -> Rejected by `data.uid == request.auth.uid`.
5. **Oversized String Exhaustion**: `instituteName` of 5,000 characters -> Rejected by `.size() <= 200`.
6. **Client Timestamp Forgery**: `updatedAt` set to past/future timestamp instead of `request.time` -> Rejected by `data.updatedAt == request.time`.
7. **ID Poisoning Attack**: `{submissionId}` containing spaces/special chars or > 128 chars -> Rejected by `isValidId(submissionId)`.
8. **Orphaned Subcollection Write**: Creating `/users/u1/submissions/s1` when `/users/u1` does not exist -> Rejected by `exists(/databases/$(database)/documents/users/$(userId))`.
9. **Unauthorized List Scraping**: Listing `/users/u1/chatMessages` as `u2` -> Rejected by `isOwner(userId) && resource.data.userId == request.auth.uid`.
10. **Immutable Field Mutation**: Updating `userId` or `discrepancyId` on an existing submission -> Rejected by immutability gates.
11. **Invalid Enum State**: Setting submission `status: "hacked"` -> Rejected by `data.status in ['open', 'pending_review', 'resolved']`.
12. **Chat History Tampering**: Attempting `update` on `/users/u1/chatMessages/m1` -> Rejected (`allow update: if false`).
