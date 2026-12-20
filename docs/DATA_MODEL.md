# Smart HealthCare – Data Model (PostgreSQL)

Source of truth: `backend/src/db/schema/*.ts` (Drizzle). SQL migrations: `backend/drizzle/`.
Conventions: UUID primary keys (`gen_random_uuid()`), `snake_case` columns, `timestamptz` everywhere,
`created_at` / `updated_at` on mutable tables, enums for fixed value sets.

## Tables by area

| Area | Table | Purpose |
|---|---|---|
| Identity | `users` | Every account (patient, doctor, hospital_staff, pharmacist, admin). Email unique ignoring case. |
| | `sessions` | Rotating refresh-token sessions; `family_id` for reuse detection, `last_activity_at` for the 30-min idle timeout. |
| | `one_time_codes` | Hashed one-time codes for verification, login and password reset. |
| Organizations | `hospitals`, `departments` | Hospitals and their departments. |
| | `pharmacies` | Pharmacies. |
| | `doctors` | Doctor profile (specialty, licence) linked to a user. |
| | `doctor_hospitals` | Which hospitals a doctor works at (join table). |
| | `hospital_staff`, `pharmacy_staff` | Staff accounts linked to their hospital or pharmacy. |
| Patient | `patients` | Master record. National ID stored **only** as AES-256-GCM ciphertext + HMAC blind index (unique). |
| | `patient_allergies` | Allergies, optionally linked to a medication for drug–allergy checks. |
| | `patient_chronic_conditions` | Chronic diseases (shown on the emergency card). |
| | `emergency_access_tokens` | The emergency card: the QR token's SHA-256 hash, what the card `shows`, when it was last scanned, and `revoked_at`. |
| | `medications` | Medicine catalogue. |
| Clinical | `encounters` | Visits with notes; `external_ref` links a hospital's own record number. |
| | `diagnoses` | Diagnoses (ICD-10 code, status). |
| | `lab_reports`, `lab_results` | Lab orders/reports and their individual values. |
| | `files` | Metadata for uploaded files (bytes live in the storage backend). |
| Prescriptions | `prescriptions` | E-prescription with `public_code` for pharmacy lookup and a server `signature`. |
| | `prescription_items` | Medicines on a prescription; `dispensed_quantity` ≤ `quantity`. |
| | `prescription_dispensations` | Each dispensing event (supports partial dispensing). |
| | `interaction_checks` | Drug–drug / drug–allergy check saved with the prescription; doctor override reason. |
| Access control | `consents` | Patient grants a doctor, hospital or pharmacy access to chosen record categories, optionally until a date. |
| | `break_glass_accesses` | Emergency access without consent: mandatory reason, expiry, admin review. |
| Engagement | `appointments` | Requests and bookings: the time the patient asked for (`requested_start`), the time agreed, the clinic's `response_note`, status and who cancelled. |
| | `medication_reminders` | A patient's daily reminder times for one medicine on a prescription, in their time zone, from `starts_on` to `ends_on`; `last_sent_for` stops a time being sent twice. |
| | `notifications` | In-app notifications. |
| Audit | `audit_logs` | Append-only, SHA-256 hash-chained log of every access and change. |
| | `audit_chain_head` | Single row holding the chain tip; locked by writers so the chain can't fork. |

## Integrity rules enforced by the database

- **Audit log is append-only:** triggers reject `UPDATE`, `DELETE` and `TRUNCATE` on `audit_logs`, and deleting the chain head. This is tamper-*evident* together with the hash chain, not tamper-proof (a superuser can disable triggers; the chain check detects it).
- **Consents:** exactly one grantee column is set and it matches `grantee_type`; scopes not empty; expiry after grant.
- **Prescriptions:** expiry after issue; item quantity > 0; dispensed quantity within 0…quantity.
- **Break-glass:** reason at least 10 characters; expiry after start.
- **Appointments:** end after start.
- **Emergency card:** at most one active (not revoked) card per patient.
- **Medicine reminders:** 1–6 times; at most one active reminder per prescribed medicine.
- **Clinical records use `ON DELETE RESTRICT`:** a patient, doctor or encounter with medical history cannot be deleted by accident.
- `audit_logs` has no foreign keys on purpose: audit rows must outlive the rows they describe and never block other changes.

Migrations are in `backend/drizzle/`. `0004_phase4_card_appointments_reminders.sql` (Phase 4) adds
`medication_reminders`, the card's `shows`, the appointment columns above and the `reminder`
notification type; it only adds, so it applies to an existing database with `npm run db:migrate`.
`0005_remove_ai.sql` drops the unused AI storage (`symptom_checks` and
`interaction_checks.model_version`): the prototype has no AI features.

## Mapping from the earlier MongoDB design

| MongoDB (before) | PostgreSQL (now) |
|---|---|
| Embedded arrays (allergies, conditions, prescription items, lab values, doctor's hospitals) | Child tables with foreign keys |
| Free-form documents | Typed columns + enums + check constraints; `jsonb` only for safety-check findings and audit details |
| GridFS for lab files | `files` metadata table + storage interface (local folder in development) |
| Insert-only DB user for the audit log | Database triggers + hash chain written inside transactions |
| No multi-document transactions on the free tier | Prescription, interaction check and audit entry saved in one transaction |
