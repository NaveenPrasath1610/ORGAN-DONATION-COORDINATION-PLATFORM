# Security Specification — Meridian Transplant Network

## 1. Data Invariants
1. **PII Isolation**: User email, phone number, and emergency contact details live exclusively in `/userPrivate/{userId}` and are readable/writable only by `request.auth.uid == userId` or verified admins. Clinical registries (`/donorPledges`, `/donorOrgans`, `/recipients`, `/matches`) contain only anonymized codes (`DNR-XXXX`, `ORG-XXXX`, `REC-XXXX`).
2. **Role Integrity (Anti-Privilege-Escalation)**: Non-admin users registering in `/users/{userId}` can only self-register with `role == 'donor'` and `verified == false`. Only a verified admin/lead coordinator (`isAdmin()`) may promote a profile to `hospital` or `coordinator` or set `verified == true`.
3. **Master Gate for Communication Channels**: Access to `/channels/{channelId}/messages/{messageId}` requires existence of a membership document at `/channels/{channelId}/members/$(request.auth.uid)` OR verified coordinator/admin status, ensuring zero unauthorized eavesdropping or message injection.
4. **Terminal State Locking**: Once `/donorOrgans/{organId}` reaches `'transplanted'` or `'expired'`, `/recipients/{recipientId}` reaches `'transplanted'`, or `/matches/{matchId}` reaches `'completed'` or `'declined'`, non-admin updates are strictly rejected.
5. **Temporal Integrity & Immutability**: All `createdAt` and `updatedAt` timestamps must match `request.time`. Ownership fields (`ownerUid`, `registeredByUid`, `createdByUid`, `senderUid`) are immutable after creation and validated against `request.auth.uid`.
6. **Path & Payload Bounding**: All document IDs satisfy `isValidId(id)` (`^[a-zA-Z0-9_\-]+$`, max 128 chars). Every string and array enforces explicit `.size()` bounds.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Self-Promotion Escalation**: `POST /users/{uid}` with `{ role: 'coordinator', verified: true }` by a regular authenticated user -> **PERMISSION_DENIED**.
2. **Email Spoofing**: Request claiming admin email where `request.auth.token.email_verified == false` -> **PERMISSION_DENIED**.
3. **Shadow Field Injection**: `POST /donorPledges/{id}` adding an undeclared key `isAdminApproved: true` -> **PERMISSION_DENIED** (rejected by `keys().hasOnly(...)`).
4. **PII Cross-Read**: User A attempting `GET /userPrivate/{userB}` -> **PERMISSION_DENIED**.
5. **Donor Snooping on Recipients**: Unverified `'donor'` user attempting `LIST /recipients` or `LIST /donorOrgans` -> **PERMISSION_DENIED**.
6. **Channel Eavesdropping**: User not in `/channels/{id}/members` attempting `GET /channels/{id}/messages/{msgId}` -> **PERMISSION_DENIED**.
7. **Sender Spoofing**: Authenticated channel member posting message with `senderUid: 'otherUserUid'` -> **PERMISSION_DENIED**.
8. **Timestamp Forgery**: Creating a channel message with backdated `createdAt` != `request.time` -> **PERMISSION_DENIED**.
9. **Terminal State Bypass**: Hospital user attempting to update a match with existing `status == 'completed'` back to `'proposed'` -> **PERMISSION_DENIED**.
10. **ID Poisoning**: Writing to `/donorOrgans/{1500_char_id}` -> **PERMISSION_DENIED** (rejected by `isValidId()`).
11. **Unbounded Array Exhaustion**: Submitting 50 items in `hlaMarkers` array -> **PERMISSION_DENIED** (`size() <= 6`).
12. **Orphaned Match Creation**: Creating a `/matches/{matchId}` referencing a non-existent `organId` or `recipientId` -> **PERMISSION_DENIED** (`exists()` check fails).
