# Smart HealthCare – API

GraphQL at `POST /graphql`; file bytes over REST at `/api/files`. Every operation except
registration, sign-in and `health` needs `Authorization: Bearer <access token>` (see [AUTH.md](AUTH.md)).
In development, the Apollo Sandbox at `http://localhost:4000/graphql` lists every field with its description.

Who may do what is in [PERMISSIONS.md](PERMISSIONS.md). Every read of a patient's record and every
change is written to the audit chain ([AUDIT.md](AUDIT.md)).

## Errors

`errors[].extensions.code`:

| Code | Meaning |
|---|---|
| `UNAUTHENTICATED` | Not signed in; `reason` says why (refresh or sign in again) |
| `FORBIDDEN` | Role or consent doesn't allow it; `reason` is `ROLE_NOT_PERMITTED`, `NOT_OWN_RECORD` or `NO_CONSENT` for record access |
| `BAD_USER_INPUT` | Invalid input; `field` names the input field |
| `NOT_FOUND` | No such item, or not one you can see |
| `CONFLICT` | Clashes with the current state (duplicate, already dispensed, expired, signature invalid…) |
| `INTERACTION_WARNING` | A prescription has a major or contraindicated safety finding; `findings` lists them |
| `INVALID_CREDENTIALS`, `INVALID_CODE`, `RATE_LIMITED`, `ACCOUNT_LOCKED`, … | Sign-in errors, see AUTH.md |

## Reading a record

`myRecord` (patients) and `patientRecord(patientId)` (doctors, hospital staff, pharmacists) return
a `PatientRecord`. Each section is checked separately. A section you can't read comes back as
`null` with a `FORBIDDEN` error at that path, and the rest of the record still loads. Query
`accessibleSections` first and request only those sections.

```graphql
query ($p: ID!) {
  patientRecord(patientId: $p) {
    accessibleSections
    demographics { firstName lastName nationalIdMasked bloodType }
    diagnoses(paging: { limit: 20 }) { description status doctorName diagnosedAt }
    labReports { testName status results { analyte value unit flag } fileId }
  }
}
```

The full National ID is never returned; you get `nationalIdMasked` (last 4 digits only).

## Operations by area

| Area | Queries | Mutations |
|---|---|---|
| Account | `me` | `registerPatient`, `verifyEmail`, `resendVerificationCode`, `login`, `refreshSession`, `logout`, `logoutAllSessions`, `activateAccount` (invited staff), `changePassword` |
| Directory | `hospitals`, `pharmacies`, `doctors`, `medications` | — |
| Patients | `findPatient(nationalId)`, `patientRecord`, `myRecord`, `patientsSharedWithMe` | `registerPatientAtIntake`, `updateMyProfile`, `updatePatientDemographics` |
| Consent | `myConsents`, `myAccessLog` | `grantConsent`, `revokeConsent`, `breakGlass` |
| Clinical | (through the record) | `createEncounter`, `addDiagnosis`, `updateDiagnosisStatus`, `recordAllergy`, `addChronicCondition`, `orderLab`, `recordLabResults` |
| Prescriptions | `prescriptionByCode` (pharmacists) | `createPrescription`, `cancelPrescription`, `dispensePrescription` |
| Notifications | `myNotifications` | `markNotificationsRead` |
| Administration | `users`, `breakGlassAccesses`, `auditEvents`, `verifyAuditChain` | `createHospital`, `createPharmacy`, `createDepartment`, `createMedication`, `createStaffAccount`, `setUserStatus`, `addDoctorToHospital`, `removeDoctorFromHospital`, `reviewBreakGlass` |

## Main flows

**Staff accounts.** An admin runs `createStaffAccount`, and the person gets a 6-digit code by email.
They call `activateAccount(email, code, password)`, which sets their own password and signs them
in. The admin never knows the password. If the code expires (after 10 minutes), the person
requests a new one with `resendVerificationCode`.

**Hospital intake.** A clinician looks the patient up with `findPatient(nationalId)`. This is an
exact match only, and every search is audited.
- **Not found:** `registerPatientAtIntake` creates the patient, with birth date and gender read
  from the National ID. `consentAttested: true` is required: it records the patient's in-person
  consent as a consent to the hospital (or to a private doctor). It defaults to the role's
  sections and one year. When the patient later signs up with the same National ID, they see
  this consent in `myConsents` and can revoke it.
- **Found, no access:** ask the patient to grant access in their app (`grantConsent`). In an
  emergency, a doctor can use `breakGlass`.

**Prescriptions.**
1. A doctor calls `createPrescription`. Before saving, the server checks:
   - drug allergies to the prescribed medicines
   - the same medicine listed twice
   - medicines the patient is already taking on another active prescription

   A major or contraindicated finding fails the request with `INTERACTION_WARNING`. The doctor can
   resend it with an `overrideReason`, which is saved and audited.
2. The patient gets a code such as `RX-7K2M-9QXD-4HTW`.
3. The pharmacist calls `prescriptionByCode`. Spaces, dashes and lower case are accepted, and the
   lookup is audited, including codes that match nothing. The pharmacist sees:
   - that prescription only
   - the patient's name, age and gender
   - alerts for allergies to the medicines on it
   - `signatureValid`, which is false if anything on the prescription was changed after it was issued
4. `dispensePrescription` can be called several times for partial dispensing.

The server refuses to dispense an expired, cancelled or fully dispensed prescription, or one whose
signature no longer matches. The patient is notified at each step.

**Lab results.** For a test with a file:
1. Upload the file with `category=labs`.
2. Call `recordLabResults` with the returned `fileId`, plus `labReportId` to complete an order (or `testName` for a new report).
3. The patient is notified.

## Files

```
POST /api/files?patientId=<id>&category=labs|documents
Content-Type: application/pdf | image/png | image/jpeg
X-File-Name: <URI-encoded name>        (optional)
Authorization: Bearer <token>
<raw file bytes>
→ 201 { id, originalName, mimeType, sizeBytes, category, createdAt, downloadUrl }

GET /api/files/<id>
Authorization: Bearer <token>
→ the file, as an attachment
```

**Who can use them:**
- **Upload:** `labs` needs `lab:upload_result`; `documents` needs `encounter:create`. Both also need write consent for that category.
- **Download:** needs read access to the file's category, the same rule as for that section of the record.

**Checks:**
- **Real file type:** the first bytes must match the declared type. A renamed script is refused.
- **Size:** files are limited to `MAX_UPLOAD_MB` (10 MB by default).
- **Integrity:** each file's SHA-256 hash is checked again on download. A file altered on disk returns `409 FILE_CORRUPTED`.

**Safe delivery:** downloads are always sent as an attachment, with `nosniff`, `no-store` and a sandboxing CSP.

Errors come back as `{ "error": { "code", "message", "reason"? } }`, with HTTP status 400, 401, 403, 404, 409, 413 or 415.

Files are stored under `UPLOAD_DIR` (`backend/uploads`, which git ignores). Moving them to object
storage is a deployment task for Phase 7.

## Not in this step

These are deferred to their phases:
- appointments
- the emergency QR card
- the AI symptom checker and AI interaction check (the rule-based safety check above already runs)
- anonymised statistics
- real email/SMS delivery
