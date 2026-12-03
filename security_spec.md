# RAFIYA AI — Firestore Security Specification

## Core Data Invariants
1. **Strict Tenant Isolation**: Every user document, settings doc, conversation, message, and agent task lives under `/users/{userId}` and requires `request.auth.uid == userId`.
2. **Verified Email Writes**: All mutations require `request.auth.token.email_verified == true`.
3. **No Shadow Fields**: Every collection validates `keys().hasAll(...)` and `keys().hasOnly(...)` inside `isValid[Entity]()` helpers.
4. **Master Gate Integrity**: Subcollection writes (`messages`, `tasks`) verify parent conversation existence with `exists()`.
5. **Temporal Integrity**: `createdAt` and `updatedAt` must equal `request.time` on create/update, and `createdAt` + `ownerId` are immutable.
6. **Terminal State Locking**: Completed/cancelled tasks and completed messages cannot have their terminal state overwritten.
7. **Zero Secret Persistence**: Termux bearer tokens and Gemini API keys are never persisted in Firestore.

## Adversarial Test Cases (Rejected with PERMISSION_DENIED)
1. Cross-user `get` on `/users/otherUid/conversations/c1` -> Denied by `isOwner(userId)`.
2. Unverified email write -> Denied by `isVerifiedUser()`.
3. Shadow field `isAdmin: true` injected on `/users/{uid}` -> Denied by `keys().hasOnly(...)`.
4. Spoofed `ownerId` different from `request.auth.uid` -> Denied by `data.ownerId == request.auth.uid`.
5. Oversized `content` (>32,000 chars) on message -> Denied by `data.content.size() <= 32000`.
6. Client-forged `createdAt` timestamp -> Denied by `incoming().createdAt == request.time`.
7. Orphaned message under non-existent conversation -> Denied by `exists(...)`.
8. Mutating `createdAt` or `ownerId` on update -> Denied by immutability checks.
9. Updating a `completed` task status back to `running` -> Denied by `existing().status in [...]`.
10. Listing `/users` collection -> Denied by `allow list: if false`.
11. Listing another user's conversations without matching `ownerId` -> Denied by `resource.data.ownerId == request.auth.uid`.
12. Path traversal / malformed doc ID (`../bad`) -> Denied by `isValidId()`.
