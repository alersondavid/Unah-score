# Security Specification - UNAH Score

## 1. Data Invariants
1. **User Isolation**: Every `/users/{userId}` document is strictly owned by `request.auth.uid == userId`. No user can read, list, create, update, or delete another user's profile, courses, or study plans.
2. **Master Gate Relational Sync**: Every subcollection record (`/users/{userId}/courses/{courseId}` and `/users/{userId}/plans/{planId}`) requires an existing parent `/users/{userId}` document whose `uid` matches `request.auth.uid`.
3. **Immutable Ownership & Timestamps**: `uid`, `ownerId`, and `createdAt` cannot be modified after creation. `createdAt == request.time` on create; `updatedAt == request.time` on create and update.
4. **Strict Academic Domain Boundaries**:
   - `uv` must be an integer between 1 and 12.
   - `difficulty` must be in `['facil', 'media', 'dificil']`.
   - `grade` must be between 0 and 100, and if `approved == true`, `grade >= 65`.
   - `prerequisites` and `courseIds` arrays are bounded to at most 10 elements.
   - `art140Hours` areas (`cientifico`, `cultural`, `deportivo`, `social`) must each be integers between 0 and 200, with no extra keys.
   - `campusSummary` string length is bounded to `<= 280`.
5. **Verified Identity**: All writes require `request.auth != null && request.auth.token.email_verified == true`.
6. **1-to-1 University Account Isolation (`/unahAccounts/{accountHash}`)**: Each university account hash can only be claimed once (`allow update: if false`), readable/deletable strictly by `resource.data.ownerUid == request.auth.uid`, and never listable (`allow list: if false`).

## 2. The "Dirty Dozen" Payloads (Expected: PERMISSION_DENIED)
1. Unauthenticated write to `/users/u1/courses/c1`.
2. Unverified email user (`email_verified: false`) attempting to create `/users/u1`.
3. Cross-user read/write: `u2` attempting to read or write `/users/u1/courses/c1`.
4. Identity spoofing: `u1` writing `/users/u1/courses/c1` with `ownerId: "u2"`.
5. Shadow field injection: `u1` creating a course with an extra `isAdmin: true` field.
6. ID poisoning: `u1` creating `/users/u1/courses/bad$id..` with invalid characters or > 128 chars.
7. Orphaned subcollection write: `u1` creating `/users/u1/courses/c1` when `/users/u1` does not exist.
8. Grade invariant violation: `u1` marking `approved: true` with `grade: 40` (below UNAH passing grade 65).
9. Unbounded array DoS: `u1` writing `prerequisites` with 15 items (`> 10`).
10. Timestamp forgery: `u1` setting `createdAt` to a client-supplied past timestamp instead of `request.time`.
11. Immutable field tampering: `u1` updating `ownerId` or `createdAt` on an existing course.
12. Unauthorized list scraping: `u2` querying `list` on `/users/u1/courses` or anyone listing `/users` or `/unahAccounts`.
13. University account hijack: `u2` attempting to overwrite or read `/unahAccounts/{accountHash}` owned by `u1`.
14. Art. 140 bounds abuse: `u1` setting `art140Hours.cientifico: 999` (`> 200`) or injecting extra area key `admin: 10`.
