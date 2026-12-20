# Smart HealthCare – Permissions and Consent

Two layers, both enforced on the server for every request. The UI may use `me.permissions` to
show or hide buttons, but that is never what protects the data.

Code: `backend/src/services/authz/permissions.ts` (layer 1) and `policy.ts` (layer 2).
Tests: `permissions.test.ts`, `policy.test.ts` (full matrix) and `policy.int.test.ts` (database).
Changing any table below means changing the code **and** the expected tables in the tests.

## Layer 1 – What each role may do (RBAC)

| Permission | Patient | Doctor | Hospital staff | Pharmacist | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| `record:read_own` – read own record | ✓ | | | | |
| `consent:manage_own` – grant / change / revoke access | ✓ | | | | |
| `emergency_card:manage_own` – QR emergency card | ✓ | | | | |
| `appointment:book_own` | ✓ | | | | |
| `reminder:manage_own` – medicine reminders | ✓ | | | | |
| `access_log:read_own` – who viewed my record | ✓ | | | | |
| `patient:search` – find by National ID | | ✓ | ✓ | | |
| `patient:register` – intake without an account | | ✓ | ✓ | | |
| `record:read_patient` – read others' records (layer 2 decides what) | | ✓ | ✓ | ✓ | |
| `encounter:create` | | ✓ | ✓ | | |
| `diagnosis:create` | | ✓ | | | |
| `allergy:record` | | ✓ | | | |
| `condition:record` – chronic conditions | | ✓ | | | |
| `lab:order` | | ✓ | | | |
| `lab:upload_result` | | ✓ | ✓ | | |
| `prescription:create` / `prescription:cancel` | | ✓ | | | |
| `appointment:manage` | | ✓ | ✓ | | |
| `break_glass:invoke` – emergency access | | ✓ | | | |
| `prescription:view_by_code` / `prescription:dispense` | | | | ✓ | |
| `user:manage`, `organization:manage` | | | | | ✓ |
| `break_glass:review`, `audit:read`, `stats:read_anonymized` | | | | | ✓ |

### Operations: which permission each API call needs

Checked through the real API by `backend/src/graphql/authzMatrix.int.test.ts` (Phase 6.1): every
query and mutation is called anonymously and as each role. Roles without the permission get
`FORBIDDEN` naming it; anonymous callers get `UNAUTHENTICATED`. A new operation fails that test
until it is added to its table and here.

| Needs | Operations |
|---|---|
| Nothing (anyone) | `health`, `emergencyCard`, `login`, `registerPatient`, `verifyEmail`, `resendVerificationCode`, `activateAccount`; `refreshSession` and `logout` use the refresh cookie |
| Signed in, any role | `me`, `changePassword`, `logoutAllSessions`, `myNotifications`, `markNotificationsRead`, `hospitals`, `pharmacies`, `doctors`, `medications`, `myHospitals` |
| `record:read_own` | `myRecord`, `updateMyProfile` |
| `consent:manage_own` | `myConsents`, `grantConsent`, `changeConsent`, `revokeConsent` |
| `access_log:read_own` | `myAccessLog` |
| `emergency_card:manage_own` | `myEmergencyCard`, `createEmergencyCard`, `updateEmergencyCard`, `revokeEmergencyCard` |
| `appointment:book_own` | `myAppointments`, `requestAppointment`, `cancelMyAppointment` |
| `reminder:manage_own` | `myReminders`, `setReminder`, `stopReminder` |
| `record:read_patient` or `record:read_own` | `patientRecord` (a patient only ever gets their own: `NOT_OWN_RECORD`) |
| `record:read_patient` | `patientsSharedWithMe` |
| `patient:search` | `findPatient` |
| `patient:register` | `registerPatientAtIntake`, `updatePatientDemographics` |
| `encounter:create` | `createEncounter` |
| `diagnosis:create` | `addDiagnosis`, `updateDiagnosisStatus` |
| `allergy:record` | `recordAllergy` |
| `condition:record` | `addChronicCondition` |
| `lab:order` | `orderLab` |
| `lab:upload_result` | `recordLabResults`, `hospitalLabOrders`; also uploading a lab file |
| `prescription:create` | `createPrescription`, `myIssuedPrescriptions` |
| `prescription:cancel` | `cancelPrescription` |
| `break_glass:invoke` | `breakGlass`, `myEmergencyAccesses` |
| `appointment:manage` | `clinicAppointments`, `confirmAppointment`, `declineAppointment`, `recordAppointmentOutcome` |
| `prescription:view_by_code` | `prescriptionByCode` |
| `prescription:dispense` | `dispensePrescription`, `pharmacyDispensations` |
| `user:manage` | `users`, `staffAccounts`, `createStaffAccount`, `resendStaffInvitation`, `setUserStatus` |
| `organization:manage` | `createHospital`, `createPharmacy`, `createDepartment`, `createMedication`, `addDoctorToHospital`, `removeDoctorFromHospital` |
| `break_glass:review` | `breakGlassAccesses`, `reviewBreakGlass` |
| `audit:read` | `auditEvents`, `verifyAuditChain` |

`encounter:create` also covers uploading other documents. Passing the role check is only the
first gate: anything about a patient then goes through layer 2. Acting on a particular consent,
appointment, reminder, diagnosis or prescription also needs it to be the caller's own (otherwise
`NOT_FOUND` or `FORBIDDEN`).

## Layer 2 – Which parts of which patient's record (consent policy)

**decision = role cap ∩ (own record | active consent | active break-glass)**

Record categories: `demographics`, `encounters`, `diagnoses`, `prescriptions`, `labs`,
`allergies`, `chronic_conditions`, `documents`.

### Role caps: the most a role can ever reach in someone else's record

| Category | Doctor read | Doctor write | Hospital staff read / write | Pharmacist read | Admin |
|---|:-:|:-:|:-:|:-:|:-:|
| demographics | ✓ | | ✓ | ✓ | |
| encounters | ✓ | ✓ | ✓ | | |
| diagnoses | ✓ | ✓ | | | |
| prescriptions | ✓ | ✓ | | ✓ | |
| labs | ✓ | ✓ | ✓ | | |
| allergies | ✓ | ✓ | | | |
| chronic_conditions | ✓ | ✓ | | | |
| documents | ✓ | ✓ | ✓ | | |

Pharmacists write nothing in the record; dispensing is a separate action on the prescription the
patient presents. Admins see no patient data at all (report §1.4); they manage accounts and review
audit logs and break-glass events.

### Where access comes from

| Basis | Who | Scope | Ends when |
|---|---|---|---|
| **Own record** | The patient | Read everything; write only `demographics` | — |
| **Consent** | A doctor, a hospital (covers its affiliated doctors and its staff) or a pharmacy | The categories the patient chose, cut down to the role cap | Revoked, expired, or `status` not `active` |
| **Break-glass** | The doctor who opened it, for that patient only | Everything in the doctor's cap, read and write | Its `expires_at` |
| **Prescription code** | The pharmacist the patient hands the code to | That one prescription, the patient's name, age and gender, and allergy alerts for the medicines on it | The prescription is dispensed, cancelled or expired |

- Consent can never widen a role: a pharmacy given `diagnoses` still cannot read diagnoses.
- Revoking or changing a consent takes effect on the next request. A change (`changeConsent`) closes the old consent and opens the new one in one transaction, so access never lapses or doubles in between.
- Break-glass requires a reason (at least 10 characters), is time-limited, is always audited (Step 2.6) and reviewed by an admin.
- Time windows are checked against the API server's clock, the same clock every timestamp is stamped with (Phase 6; before, the database's clock was used, which runs a second or so apart under Docker). A consent or emergency access counts from the moment it is created, with one minute of slack on its start time. Without it, a backwards clock correction (measured at up to ~200 ms under Docker) could briefly refuse a consent the patient has just given. A start time hours or days ahead is still ignored, and expiry is exact.

### Denial reasons (`extensions.reason` on `FORBIDDEN`)

| Reason | Meaning |
|---|---|
| `ROLE_NOT_PERMITTED` | The role can never reach this category (or this action) |
| `NOT_OWN_RECORD` | A patient asked for someone else's record |
| `NO_CONSENT` | The role could, but the patient has not given this user access |

## Decisions taken in Step 2.7

- **Pharmacists and allergies.** Pharmacists still cannot read the allergy list (report §3.3.4).
  When they look up a prescription, they see an alert only for allergies to medicines on that
  prescription. That is what safe dispensing needs, and nothing more of the record.
- **Patients registered at a hospital.** `registerPatientAtIntake` requires the clinician to confirm
  that the patient agreed in person, and records that as a normal consent to the hospital (or the
  private doctor). It defaults to the role's sections and one year. There is no hidden "own
  records" rule: the consent is visible to the patient once they sign up, and they can revoke it.
- **Prescription codes as consent.** Handing a code to a pharmacist is consent for that one
  prescription only. Codes have 60 random bits, so they can't be guessed, and every lookup is
  audited, including codes that match nothing.
  With the prescription the pharmacist sees when and where it was dispensed before. For another
  pharmacy's handovers they see only the pharmacy's name, not its pharmacist or notes.
- **The pharmacy's dispensing register.** `pharmacyDispensations` lists what the pharmacist's own
  pharmacy handed over: the patient's name, the code and what was given, which the pharmacy
  already saw when the code was presented. Nothing more of the record. Opening it is audited.
- **The hospital lab's queue.** `hospitalLabOrders` lists tests ordered at the caller's hospital
  that are waiting for results, only for patients whose lab results the caller may read now; the
  patient's name only when personal details are shared too. Each patient listed is audited as a
  lab read, as if their lab results had been opened.
- **Admins.** Admins see who opened emergency access and the reason given, never clinical content.
  The admin console shows staff names, contact details and workplaces, and the audit log shows
  who did what with a patient's record id, never the patient's name or anything in the record.

## Decisions taken in Phase 4

- **The emergency card is open to whoever holds it.** No sign-in is needed: a paramedic or a
  passer-by with a phone must be able to read it. The patient chooses what it shows (by default
  everything below), and it never shows the National ID or anything else from the record. The
  QR's token is long and random (256 bits), lives only after the `#` of the link, and is stored
  as a hash. Every scan is audited and the patient is told; they can replace or turn off the card
  at any time.
- **Appointments share nothing from the record.** The clinic sees the patient's name, age and the
  reason they typed. A doctor sees their own appointments, including private-clinic ones; hospital
  staff see appointments at their hospital only. Opening the list is audited.
- **Reminders are the patient's own.** Only the patient sets or sees them, for medicines on their
  own current prescriptions.
