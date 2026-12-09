# REDTEXT Firestore Security Specification (Phase 0)

## 1. Data Invariants
1. A `PublicProfile` document at `/publicProfiles/{userId}` can only be created, read, updated, or deleted by the authenticated owner (`request.auth.uid == userId`) whose email is verified (`request.auth.token.email_verified == true`), and must have `uid == userId` immutable after creation.
2. Private PII (`email`, `phone`, `phoneVerifiedAt`) is strictly isolated in `/users/{userId}/private/info` (`docId == 'info'`) and is readable/writable ONLY by the verified owner (`request.auth.uid == userId`).
3. No unverified user (`email_verified == false`) or unauthenticated client may read or write any document.
4. All string lengths, hex color regexes (`^#[0-9a-fA-F]{6}$`), enum allowlists (`deviceType`, `authMethod`), and ID regexes (`^[a-zA-Z0-9_-]+$`, max 128 chars) are enforced in `isValidPublicProfile` and `isValidPrivateUserInfo`.
5. `createdAt` must equal `request.time` on create and remain immutable on update; `updatedAt` must equal `request.time` on both create and update.

## 2. The "Dirty Dozen" Attack Payloads (All Must Return PERMISSION_DENIED)
1. **Unauthenticated Write**: Creating `/publicProfiles/attacker` with `request.auth == null`.
2. **Unverified Email Spoof**: Creating `/publicProfiles/user1` with `request.auth.token.email_verified == false`.
3. **Cross-Owner Identity Spoofing**: User `alice` creating `/publicProfiles/bob` or setting `data.uid = 'bob'`.
4. **Shadow / Ghost Field Injection**: Creating `/publicProfiles/alice` with extra field `isAdmin: true`.
5. **Update-Gap Role Escalation**: Updating `/publicProfiles/alice` to inject `role: 'admin'`.
6. **Immutable Owner Mutation**: Updating `/publicProfiles/alice` changing `uid` from `'alice'` to `'bob'`.
7. **Temporal Forgery on Create**: Creating `/publicProfiles/alice` with `createdAt` set to a past client timestamp instead of `request.time`.
8. **Temporal Mutation on Update**: Updating `/publicProfiles/alice` altering `createdAt`.
9. **Resource Poisoning via Oversized ID**: Accessing `/publicProfiles/${'a'.repeat(200)}`.
10. **Payload Poisoning via Invalid Color/Type**: Setting `avatarColor: 'not-a-hex'` or `name` > 32 chars.
11. **PII Blanket Read Leak**: User `alice` attempting `get(/users/bob/private/info)` or `list(/users/bob/private)`.
12. **Client-Delegated List Scraping**: Running `list(/publicProfiles)` without `where('uid', '==', request.auth.uid)` or trying to read another user's private info via wildcard path.
