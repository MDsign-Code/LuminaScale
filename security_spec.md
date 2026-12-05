# Security Specification & Payload-First TDD (`LuminaScale`)

## 1. Data Invariants
1. **Strict Private Ownership**: Every document under `/users/{userId}`, `/users/{userId}/presets/{presetId}`, and `/users/{userId}/snapshots/{snapshotId}` is strictly private to the verified owner (`request.auth.uid == userId && resource.data.ownerId == request.auth.uid`).
2. **Master Gate Parent Consistency**: Presets and Snapshots cannot be created or accessed unless the parent `/users/{userId}` document exists and is owned by `request.auth.uid`.
3. **Zero Unencrypted Cloud Snapshots**: Every document in `/users/{userId}/snapshots/{snapshotId}` must have `encrypted == true` and a non-empty bounded `encryptedPayload` (`16 <= size <= 180000`).
4. **Immutable Identity & Server Timestamps**: `ownerId` and `createdAt` are immutable after creation; `createdAt` (on create) and `updatedAt` (on create/update) must strictly equal `request.time`.
5. **Verified Account Writes**: All create, update, and delete operations require `request.auth.token.email_verified == true`.
6. **Strict Schema & Path Hardening**: Every single-document operation validates document IDs (`^[a-zA-Z0-9_\-]+$`, `<= 128` chars), blocks unknown shadow fields (`hasOnly`), and bounds every string and numeric range.

## 2. The "Dirty Dozen" Adversarial Payloads

| # | Attack Vector | Target Path | Malicious Payload / Operation | Expected Result |
|---|---------------|-------------|-------------------------------|-----------------|
| 1 | Unauthenticated Read | `/users/u1` | `GET` without auth | `PERMISSION_DENIED` |
| 2 | Cross-User Profile Read (PII/Vault Leak) | `/users/u1` | `GET` authenticated as `u2` | `PERMISSION_DENIED` |
| 3 | Unverified Email Write | `/users/u1` | `CREATE` with `email_verified: false` | `PERMISSION_DENIED` |
| 4 | Identity Spoofing | `/users/u1` | `CREATE` with `ownerId: "u2"` as `u1` | `PERMISSION_DENIED` |
| 5 | Shadow Field Injection | `/users/u1` | `CREATE` adding `isAdmin: true` | `PERMISSION_DENIED` |
| 6 | ID Poisoning (>128 chars / bad chars) | `/users/u1/presets/../../bad$id` | `CREATE` preset with invalid ID | `PERMISSION_DENIED` |
| 7 | Client Timestamp Spoofing | `/users/u1/presets/p1` | `CREATE` with past timestamp instead of `request.time` | `PERMISSION_DENIED` |
| 8 | Out-of-Range Value Poisoning | `/users/u1/presets/p1` | `CREATE` with `sharpness: 9999` or `scale: 16` | `PERMISSION_DENIED` |
| 9 | Immutable Field Tampering | `/users/u1/presets/p1` | `UPDATE` modifying `ownerId` or `createdAt` | `PERMISSION_DENIED` |
| 10 | Orphaned Subcollection Write (Master Gate) | `/users/u9/presets/p1` | `CREATE` when `/users/u9` parent doc does not exist | `PERMISSION_DENIED` |
| 11 | Unencrypted Snapshot Downgrade | `/users/u1/snapshots/s1` | `CREATE` with `encrypted: false` | `PERMISSION_DENIED` |
| 12 | Oversized Payload Exhaustion | `/users/u1/snapshots/s1` | `CREATE` with `encryptedPayload` > 180,000 chars | `PERMISSION_DENIED` |
