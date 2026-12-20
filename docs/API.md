# Smart HealthCare – API

GraphQL at `POST /graphql`; file bytes over REST at `/api/files`. Every operation except
registration, sign-in, `health` and `emergencyCard(token)` needs `Authorization: Bearer <access token>` (see [AUTH.md](AUTH.md)).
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
| `RATE_LIMITED` | Too many attempts; `retryAfterSeconds` says when to try again. File uploads answer HTTP 429 with `Retry-After` instead. The limits are in [SECURITY.md](SECURITY.md#a06-insecure-design-resource-exhaustion) |
| `INVALID_CREDENTIALS`, `INVALID_CODE`, `ACCOUNT_LOCKED`, … | Sign-in errors, see AUTH.md |

A request is refused before it runs if it has more than 2,000 tokens, nests more than 10 levels deep
or asks for more than 20 top-level fields (aliases included). Batched requests (a JSON array) are
not accepted. A request a browser could send cross-site without asking first (a `GET`, or a `POST`
that isn't `application/json`) is refused unless it carries an `apollo-require-preflight` or
`x-apollo-operation-name` header (CSRF prevention).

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

`emergencyAccessUntil` (on the record and on `findPatient`) is when the caller's own emergency
access to this patient ends, or `null` when there is none. On diagnoses and prescriptions, `mine`
says whether the caller wrote them: only the author can change a diagnosis's status or cancel a
prescription.

**For the history (Step 4.1).** Diagnoses and prescriptions have `hospitalName`: the hospital of
the visit they were made in, or `null` when they weren't made in a visit. Prescriptions also have
`dispensations`, every handover at a pharmacy, oldest first, with the pharmacy and what it gave.
The pharmacist's name and note are given only to staff of the pharmacy that handed it over (as in
`prescriptionByCode`); everyone else gets `null` for them. The web app's History tab builds one
list from these sections; it needs no separate query, so it follows each section's consent check.

**A doctor's own lists.** `myIssuedPrescriptions` returns the prescriptions the doctor wrote, for
patients who still let them read prescriptions; each view is audited per patient.
`myEmergencyAccesses` returns the doctor's emergency accesses with the reason, whether each is
still open, and the admin's review. In both, `patientName` is given only while the doctor may
still read the patient's personal details. `myHospitals` returns the hospitals the doctor works at.

## Operations by area

| Area | Queries | Mutations |
|---|---|---|
| Account | `me` | `registerPatient`, `verifyEmail`, `resendVerificationCode`, `login`, `refreshSession`, `logout`, `logoutAllSessions`, `activateAccount` (invited staff), `changePassword` |
| Directory | `hospitals`, `pharmacies`, `doctors`, `medications`, `myHospitals` | — |
| Patients | `findPatient(nationalId)`, `patientRecord`, `myRecord`, `patientsSharedWithMe` | `registerPatientAtIntake`, `updateMyProfile`, `updatePatientDemographics` |
| Consent | `myConsents`, `myAccessLog`, `myEmergencyAccesses` (doctors) | `grantConsent`, `changeConsent`, `revokeConsent`, `breakGlass` |
| Clinical | `hospitalLabOrders` (hospital staff and doctors) | `createEncounter`, `addDiagnosis`, `updateDiagnosisStatus`, `recordAllergy`, `addChronicCondition`, `orderLab`, `recordLabResults` |
| Prescriptions | `prescriptionByCode` and `pharmacyDispensations` (pharmacists), `myIssuedPrescriptions` (doctors) | `createPrescription`, `cancelPrescription`, `dispensePrescription` |
| Emergency card | `myEmergencyCard` (patients), `emergencyCard(token)` (no sign-in) | `createEmergencyCard`, `updateEmergencyCard`, `revokeEmergencyCard` |
| Appointments | `myAppointments` (patients), `clinicAppointments(past)` (doctors and hospital staff) | `requestAppointment`, `cancelMyAppointment`, `confirmAppointment`, `declineAppointment`, `recordAppointmentOutcome` |
| Reminders | `myReminders` | `setReminder`, `stopReminder` |
| Notifications | `myNotifications` | `markNotificationsRead` |
| Administration | `users`, `staffAccounts`, `breakGlassAccesses`, `auditEvents`, `verifyAuditChain` | `createHospital`, `createPharmacy`, `createDepartment`, `createMedication`, `createStaffAccount`, `resendStaffInvitation`, `setUserStatus`, `addDoctorToHospital`, `removeDoctorFromHospital`, `reviewBreakGlass` |

## Main flows

**Changing what a patient shares.** `changeConsent(id, scopes, expiresAt)` replaces an active
consent with a new one for the same doctor, hospital or pharmacy, in one transaction: the old one
is closed (`revokedAt`) and the new one starts at the same moment, so there is never a gap where
nothing is shared, or an overlap where both count. The patient's history keeps both. It returns
the new consent. A consent that was already stopped or has ended gives `CONFLICT` (share again
with `grantConsent` instead); someone else's gives `NOT_FOUND`. The recipient is notified only
when sections were added. `expiresAt: null` means "until the patient stops it".

**Staff accounts.** An admin runs `createStaffAccount`, and the person gets a 6-digit code by email.
They call `activateAccount(email, code, password)`, which sets their own password and signs them
in. The admin never knows the password. If the code expires (after 10 minutes), the person
requests a new one with `resendVerificationCode`, or an admin sends one with
`resendStaffInvitation(userId)` (only while the account is still waiting to be activated, and not
within a minute of the last code).

**The admin console.** `staffAccounts(filter)` lists every account except patients (up to 200),
with where each person works: a doctor's hospitals, specialty and license; a staff member's
hospital and job title; a pharmacist's pharmacy. It filters by role, status and a name or email
search. `breakGlassAccesses` also gives the doctor's user id, the review's `outcome`
(`justified` or `not_justified`), its `reviewNotes` and `reviewedByName`. `auditEvents` gives the
`actorName` of each event. None of these include anything from a patient's record.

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
   - `dispensations`: earlier handovers, oldest first (another pharmacy's are named by pharmacy only)
4. `dispensePrescription` can be called several times for partial dispensing.
5. `pharmacyDispensations` is the pharmacy's own register of handovers, newest first.

The server refuses to dispense an expired, cancelled or fully dispensed prescription, or one whose
signature no longer matches. The patient is notified at each step.

**Lab results.** `hospitalLabOrders` is the lab's work list: tests ordered at the caller's
hospitals and not yet resulted, oldest first, only for patients whose lab results the caller may
read (each patient listed is audited as a lab read). For a test with a file:
1. Upload the file with `category=labs`.
2. Call `recordLabResults` with the returned `fileId`, plus `labReportId` to complete an order (or `testName` for a new report).
3. The patient is notified.

**Emergency card.** A patient turns the card on with `createEmergencyCard(shows)`, choosing any of
`name_age`, `blood_type`, `allergies`, `conditions` and `emergency_contact`. The card's `token` (43
characters) goes in the QR as `/emergency#<token>`: after the `#`, so it is never sent to a web
server or written to its logs. The server keeps only the token's SHA-256 hash.
- `emergencyCard(token)` needs no sign-in and returns only what the patient chose, never the
  National ID or anything else from the record. A token that is unknown, malformed or revoked
  returns `null`.
- Every scan is audited (`read` on `emergency_card`; a signed-in clinician is named in the log) and
  the patient is notified, at most once every 10 minutes.
- `updateEmergencyCard(shows)` changes what it shows and keeps the QR. Calling
  `createEmergencyCard` again replaces the QR (the old one stops working); `revokeEmergencyCard`
  turns it off. A patient has at most one active card.

**Appointments.** There are no published time slots: the patient asks, the clinic replies.
1. The patient calls `requestAppointment(input)` with a doctor, one of that doctor's hospitals (or
   `hospitalId: null` for the doctor's own clinic), a start time and a reason. The time must be at
   least an hour away and within 180 days, and a patient can have 3 requests waiting at once. The
   doctor is notified.
2. `clinicAppointments(past)` is the clinic's list: a doctor sees their own appointments; hospital
   staff see those at their hospitals. Each list read is audited (`appointment_list`).
3. The doctor or desk calls `confirmAppointment(id, input)`. Without `start` it confirms the time
   asked for; with a different `start`, a `note` for the patient is required (`requestedStart`
   keeps what was asked). `durationMinutes` is 5–240 (default 30). A confirmed appointment can be
   moved the same way. `declineAppointment(id, note)` declines a request or cancels a booking.
4. After it starts, `recordAppointmentOutcome(id, outcome)` marks it `completed` or `no_show`.
5. The patient can `cancelMyAppointment(id)` until it starts.

The other side is notified at each step. Only the patient's name, age and reason go to the clinic;
an appointment shares nothing from the record.

**Medicine reminders.** `setReminder(input)` sets 1–6 daily times (`HH:MM`) for one medicine on
the patient's current prescription, in the patient's time zone (an IANA name such as
`Africa/Cairo`). Calling it again replaces the times. Reminders run from today for the
prescription's number of days, and only while the prescription is issued, partly or fully
collected, and not expired; otherwise it gives `CONFLICT`. A scheduler in the server checks every
minute and sends each due time once, as a `reminder` notification; a time missed by more than 30
minutes (for example while the server was down) is skipped rather than sent late. Reminders stop
when the course ends, when the prescription is cancelled or expires, or with `stopReminder(id)`.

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

Files are stored under `UPLOAD_DIR` (`backend/uploads`, which git ignores; `.local/uploads` with
the root `npm run dev`). The prototype runs on one computer, so object storage is not planned.

## Not in the prototype

- anonymised statistics
- real email/SMS delivery (reminders and appointment updates are in-app notifications; sign-in
  codes appear in the API's terminal)
