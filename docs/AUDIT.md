# Smart HealthCare – Audit Log

Every security-relevant event is written to `audit_logs`, which is append-only and hash-chained
(report FR5.2, NFR 3.3.2). If someone edits, removes or inserts an entry, verification shows
where.

Code: `backend/src/services/audit/index.ts`. Tests: `audit.int.test.ts`.

## How the chain works

```
hash(1) = SHA-256( "000…000"  + "\n" + canonicalJson(entry 1) )
hash(n) = SHA-256( hash(n-1)  + "\n" + canonicalJson(entry n) )
```

- **Hashed fields:** time, actor and role, action, entity type and id, patient, request id,
  IP, user agent and details. The hash also includes a format version (`v: 1`), so the format can
  change later without breaking old entries.
- **Canonical JSON:** object keys are sorted at every level, so the same entry always gives the
  same text, even after PostgreSQL `jsonb` reorders the keys.
- **Chain head:** `audit_chain_head` is a single row holding the last id and hash. A writer locks
  it with `SELECT … FOR UPDATE` until its transaction commits. Concurrent requests therefore queue
  up, and the chain can never split into two branches.
- **Same transaction:** an entry is written in the same transaction as the change it describes.
  If the change rolls back, its audit entry rolls back too, and the chain head is left unchanged.

## Two layers of protection

| Layer | Stops / detects |
|---|---|
| Database trigger (migration `0001`) | Blocks `UPDATE`, `DELETE` and `TRUNCATE` on `audit_logs` from the application |
| Hash chain + `verifyAuditChain` | Detects changes made by anyone who switches the trigger off, such as a database superuser |

The chain makes tampering **visible**; it does not make it impossible. Someone with full database
access could rewrite the whole chain. To catch that too, publish the chain-head hash somewhere
they can't change, for example in a daily email or a signed file.

## Verifying

| Result | Meaning |
|---|---|
| `HASH_MISMATCH` at entry *n* | Entry *n* was edited |
| `BROKEN_LINK` at entry *n* | An entry just before *n* was deleted or inserted, or an entry was edited and its hash recomputed |
| `HEAD_MISMATCH` | Entries were deleted from the end, or the chain head was changed |

Run it in either of two ways:

- **Command line:** `npm run audit:verify`. It exits with 0 if the chain is intact, 1 if tampering was found, and 2 if the check could not run.
- **GraphQL:** `query { verifyAuditChain { valid checkedRows lastId problem { kind auditId detail } } }`. This is for admins only (`audit:read`), and each check is itself audited.

## What is recorded

| Action | When |
|---|---|
| `create` | Patient registration |
| `login` | Sign-in with a password, or the automatic sign-in after email verification |
| `login_failed` | Wrong password or unknown email (`details.reason`) |
| `logout` | Sign-out of the current session |
| `session_revoked` | Sign-out everywhere (`logout_all`), or a reused refresh token revoking the whole session family |
| `read` | Each section of a record read (`details.section`, `details.basis`); file downloads; `findPatient` searches; patients shown in a hospital's lab queue (`details.view` `lab_queue`); prescription code lookups, including codes that match nothing; a pharmacist opening their pharmacy's dispensing register (`entityType` `dispensing_register`, with the number of rows shown); each scan of a patient's emergency card (`emergency_card`, with what it showed; no actor unless a signed-in user scanned it); a doctor or desk opening their appointments list (`appointment_list`, with the number shown); an admin verifying the chain |
| `create` / `update` | Organisations, staff accounts, account status changes, an admin sending an invited person a new code (`details.event` `invitation_resent`), visits, diagnoses, allergies, conditions, lab orders and results, prescriptions, files, patient details, break-glass reviews, emergency cards (`delete` when turned off), appointment requests and each reply, cancellation and outcome (`appointment`, with the new `status`), medicine reminders (`medication_reminder`, `delete` when stopped) |
| `consent_granted` / `consent_revoked` | A patient granting or revoking access, or a clinician recording in-person consent at intake (`attestedByProvider`) |
| `consent_changed` | A patient changing what a consent covers or until when (`details.replaces` is the old consent, with `scopes`, `previousScopes` and `expiresAt`) |
| `break_glass` | A doctor opening emergency access |
| `dispense` | Each dispensing at a pharmacy |
| `interaction_override` | A doctor issuing a prescription despite a serious safety warning |

Patients see the entries about their own record with `myAccessLog`, which leaves out their own actions.

`details` must never contain passwords, tokens, verification codes or National IDs. A test checks
this for the sign-in flow.
