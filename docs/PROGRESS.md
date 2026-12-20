# Smart HealthCare – Progress

## Phase 1 – Architecture
- [x] Requirements analysis, architecture and plan approved
- [x] Database changed from MongoDB to PostgreSQL

## Phase 2 – Backend
- [x] 2.0 PostgreSQL installed locally, DATABASE_URL set (Docker container `smart-healthcare-db`, postgres:17, `select 1` verified 2026-12-16)
- [x] 2.1 Backend scaffold, health query (Express 5 + Apollo Server 6 + Drizzle; `health` returns `database: connected`, and `disconnected` when the DB is stopped; verified 2026-12-16)
- [x] 2.2 Schema and migrations (31 tables, 19 enums, 62 foreign keys; audit log UPDATE/DELETE/TRUNCATE blocked by trigger; verified 2026-12-16; see [DATA_MODEL.md](DATA_MODEL.md))
- [x] 2.3 Crypto service (AES-256-GCM National ID encryption + HMAC-SHA256 blind index; 48 unit tests pass incl. round trip, wrong key, tampering; store/lookup/decrypt checked against Postgres; verified 2026-12-16)
- [x] 2.4 Authentication and sessions (register, email code, login with lockout, rotating refresh cookie with reuse detection, 30-min idle timeout, logout / logout all; 31 integration tests on a throwaway test DB; verified 2026-12-16; see [AUTH.md](AUTH.md))
- [x] 2.5 RBAC and consent policy (role permission matrix + consent/break-glass engine with role caps; 199 tests pass, full matrix covered; verified 2026-12-16; see [PERMISSIONS.md](PERMISSIONS.md))
- [x] 2.6 Audit hash chain (SHA-256 chain written in the same transaction as each change; `verifyAuditChain` finds edited, re-hashed, deleted, inserted and cut-off entries; 225 tests pass; verified 2026-12-16; see [AUDIT.md](AUDIT.md))
- [x] 2.7 GraphQL modules and uploads. Modules for administration, directory, patients, consent and break-glass, clinical records, prescriptions and notifications, plus file upload and download. Verified 2026-12-18; see [API.md](API.md).
  - Every record section is checked by consent and audited.
  - Prescriptions are signed and checked for allergies and duplicates.
  - 256 tests pass, including real HTTP uploads.
- [x] 2.8 Synthetic seed data. Verified 2026-12-19; see [SEED.md](SEED.md).
  - `npm run db:seed` fills an empty dev database through the real services: 3 hospitals, 2 pharmacies, 17 medicines, 18 demo accounts and 9 patients' history. The audit chain verifies.
  - `npm run admin:create` creates the first admin of a real installation; that person sets their own password with a one-time code.
  - Fixed an intermittent access refusal found while testing the seed: a backwards step of the database clock could briefly hide a consent created a moment earlier.
  - 263 tests pass on three runs; the seed test passed 10 runs in a row.
- [x] 2.9 Automated tests. Verified 2026-12-19; see [TESTING.md](TESTING.md).
  - 271 tests pass on three full runs; coverage is 92.7% of lines and 80.2% of branches.
  - New tests cover hospital membership changing a doctor's access, account reactivation, user and audit search, notifications, and the three commands' exit codes.
  - GitHub Actions (`.github/workflows/backend.yml`) runs typecheck, build, a migration drift check, migrations and all tests with a coverage floor on a fresh PostgreSQL. It runs for the first time on the next push.

### Notes
- Apollo Server 6 (current) requires Node 22.18+, so the backend targets Node 22+ instead of Node 20.
- `.env` loading uses Node's built-in `process.loadEnvFile`, so there is no dotenv dependency.
- Passwords use `bcryptjs` (same bcrypt algorithm, pure JavaScript) because the native `bcrypt` package needs install scripts that npm blocks here.
- The audit chain shows tampering but cannot prevent it: someone with full database access could rewrite the whole chain. Publishing the chain-head hash outside the database would catch that (not built yet).
- Verification codes are printed to the dev server log (`DEV ONLY: one-time code`). No real email/SMS provider is planned (local prototype); production refuses to send codes until one is configured.
- Known limitation: linking a self-registration to a hospital-created record by National ID needs identity proofing before real use.
- Prescription safety rules are deterministic for now: drug allergy, duplicate in the prescription, and already on an active prescription. Drug–drug interactions would need a licensed data source; they are out of scope for the prototype.
- Uploaded files are on local disk (`backend/uploads`, which git ignores). Not planned to change: the prototype runs locally.
- Deferred to their phases: appointments, the emergency QR card, anonymised statistics.

**Phase 2 (backend) is complete.**

## Phase 3 – Frontend (web)
Decided 2026-12-19: Tailwind CSS with our own components; English first, built so Arabic
(right-to-left) can be added without rewriting screens.

- [x] 3.0 Frontend scaffold. Verified 2026-12-19.
  - Vite 8, React 19, TypeScript, Tailwind 4, React Router 8, Apollo Client 4, i18next.
  - Typed queries generated from the API schema (`backend/schema.graphql`, exported by `npm run schema:export`; a backend test fails if it is stale).
  - The home page shows the live API and database status through the Vite proxy; sign-in and refresh over the proxy were checked in the browser, and the refresh cookie is invisible to page scripts.
  - 5 component tests (API connected and unreachable, not-found page, right-to-left switching); production build OK.
  - GitHub Actions (`.github/workflows/frontend.yml`): generated types up to date, typecheck, tests, build.
- [x] 3.1 Design system. Verified 2026-12-19; see [DESIGN.md](../DESIGN.md).
  - Direction chosen 2026-12-19: "National ID card". Deep ID green, a security-print background pattern behind the patient's name, and the National ID shown split into its parts (century, birth date, governorate, serial, sex, check digit) with each part explained.
  - Targets WCAG 2.1 AA. Patients mainly on phones, staff on desktop.
  - Components in `frontend/src/ui/`:
    - button, text and select fields, alert, status tag, dialog;
    - table: sortable, with empty and loading states; on phones each row becomes a stacked item;
    - tabs: sections the patient hasn't shared stay visible, marked "Not shared"; a fade shows when more tabs are off screen;
    - National ID: only the digits the viewer may see are explained, and hidden digits are never rebuilt from other details;
    - patient identity band, including what the viewer has been allowed to see and until when.
  - App shell (`frontend/src/app/`):
    - top bar with each role's sections (at most four), and a bottom bar on phones;
    - National ID search: in the bar from 1280 px, behind a search button below that;
    - notifications bell, and the signed-in name and role.
  - Dev-only gallery at `/design` (not in the production build). Its sample data matches the demo seed, e.g. Dr Karim cannot see Sara's visits, lab results or files.
  - Independent design review: verdict "fix" with 8 changes; all were made and re-checked in the browser.
  - Tests (58 in total):
    - every colour pair meets its contrast target (27 pairs);
    - no left/right classes anywhere, so Arabic mirrors correctly;
    - an automated accessibility scan (axe-core) of the whole gallery finds nothing;
    - keyboard use of the tabs (arrow keys reversed in right-to-left), table sorting and phone layout, dialog, search panel, account menu, ID breakdown, access summary.
  - Checked in the browser:
    - at 1440, 1024 and 390 px, in left-to-right and right-to-left;
    - every role's top bar fits at 1024 px;
    - no sideways scrolling on phones;
    - the dialog keeps focus inside it and returns focus when closed.
- [x] 3.2 Sign-in. Verified 2026-12-19.
  - Pages (`frontend/src/pages/auth/`):
    - sign-in, with the reason for the last sign-out (signed out, 30 minutes idle, ended elsewhere, account disabled);
    - patient registration with National ID: Arabic digits accepted, and the ID is decoded as it is typed (birth date, governorate, sex) so people can check it against their card;
    - email code (6 digits, resend), and staff account activation (code from the admin's invitation plus a new password);
    - a development-only "Demo accounts" list on the sign-in page (removed from the production build).
  - Forms: errors next to each field, focus moves to the first problem, server errors land on the field they name; every page also works at 390 px and right to left (emails, codes, IDs and passwords stay left to right).
  - Session (`frontend/src/auth/`):
    - the access token is kept in memory only; after a reload, the refresh cookie restores the session;
    - a token about to expire is renewed before a request, and a request refused for an expired token is retried once after renewing;
    - tabs take turns renewing (Web Locks) and share the result (BroadcastChannel), because each renewal ends the previous server session; signing out in one tab signs out all;
    - 30 minutes without a click, key press or scroll in any tab signs out, with a two-minute warning and a "Stay signed in" button (WCAG 2.2.1); cached data is cleared on sign-out.
  - Routes: `/` sends each role to its own home; another role's pages redirect home; signed-in people skip the sign-in pages; after signing in, people return to the page they asked for. Role homes are placeholders until 3.3–3.7. The connection check moved to `/status`.
  - Tests (95 in total, 37 new): form rules, session store, token renewal and retry, idle warning and sign-out with a simulated clock, route guards, the four pages, and an axe scan of each with errors showing.
  - Checked in the browser against the real backend: wrong and right passwords, reload keeps the session, sign-out survives a reload, `/doctor` as a patient goes home, a new patient registered and verified with the code from the server log, a staff member invited by the admin activated their account, a second tab shares the session and signing out there signs out the first.
- [x] 3.3 Patient portal. Verified 2026-12-20.
  - Pages (`frontend/src/pages/patient/`, `frontend/src/pages/NotificationsPage.tsx`):
    - My record: name and masked ID card, severe allergies and long-term conditions first, contact details with an edit dialog (phone numbers checked before saving, emergency contact), then tabs for visits, diagnoses, lab results (values, flags, PDF), allergies, conditions and files;
    - Sharing: active sharing as cards (sections, since, until, "includes this hospital's doctors and staff"), share with a doctor, hospital or pharmacy found by name, change sections or end date, stop with a confirmation, and past sharing marked "Stopped", "Ended" or "Changed". Only sections the recipient's role can read are offered (a pharmacy: personal details and prescriptions);
    - Who viewed my record: when, who and their role, what they did, and what allowed it (your sharing, the prescription code you showed, emergency access), with a warning for each emergency access;
    - Prescriptions: codes still to collect in large type with a copy button, then past prescriptions with "1 of 1 collected";
    - Notifications (all roles): links to the right page, marked read once shown; the bell shows the unread count.
  - Backend: `changeConsent` mutation (new consent replaces the old in one transaction, audit action `consent_changed`, migration `0003_consent_changed`, recipient notified only of added sections), with an integration test. 273 backend tests pass.
  - Downloads (`frontend/src/lib/download.ts`) send the token in a header rather than the address, and renew it once if it has expired.
  - Registration now removes spaces, dashes and brackets from phone numbers before sending them (the server rejected "010 1234 5678").
  - Tests (106 in total, 11 new): each page with Sara's seeded data, sharing (share, change, stop), emergency access in the log, notifications marked read, and an axe scan of each page.
  - Checked in the browser against the real backend, at 1440 and 390 px and right to left: Sara's record, sharing, access log, prescriptions and notifications match the seed; as the 3.2 test patient: shared with Dr Karim, changed what he sees, stopped; Youssef's lab report PDF downloads.
- [x] 3.4 Doctor dashboard. Verified 2026-12-20.
  - Pages (`frontend/src/pages/doctor/`):
    - Patients (`/doctor`): find a patient by National ID (spaces and dashes accepted, checked before searching); the result says not found, no access (with emergency access), or who it is and what the doctor can see. Below it, everyone who shares their record with the doctor, directly or through a hospital, with what and until when;
    - Patient record (`/doctor/patients/:id`): the patient's card, allergy and condition alerts, what the patient shares (and what not), then tabs for each section. Sections not shared are marked and never requested. Write a prescription, record a visit and add a diagnosis appear only where the doctor may write. A doctor can change the status only of diagnoses they made, and cancel only their own prescriptions not yet collected. Under emergency access a red banner shows when it ends;
    - New prescription (`/doctor/patients/:id/prescribe`): medicine search, dose, frequency, route, days, quantity, instructions, linked visit, validity and notes. Warnings appear as medicines are chosen (recorded allergy, already taking it, listed twice). When the server's safety check stops it, the findings are shown and the doctor can still issue it with a clinical reason, which is recorded;
    - Prescriptions (`/doctor/prescriptions`): prescriptions the doctor wrote, for patients who still share their prescriptions, with cancel;
    - Emergency access (`/doctor/emergency`): find the patient, give the reason and how long (15 minutes to 4 hours), then the record opens. The doctor's past uses are listed with the admin's review.
  - The top bar has a National ID search for doctors. It opens the Patients page with the ID in the page's memory, never in the address.
  - Backend: `myIssuedPrescriptions`, `myEmergencyAccesses` and `myHospitals` queries; `emergencyAccessUntil` on the record and on `findPatient`; `mine` on diagnoses and prescriptions. Patient names are given only while the doctor may still read the patient's personal details. 3 new integration tests; 276 backend tests pass.
  - Each role's pages now load on first visit (their own script file), so a patient's phone doesn't download the doctor's screens.
  - Records are cached by patient (`PatientRecord` keyed by `patientId`), so the record page's two queries don't overwrite each other.
  - Tests (115 in total, 9 new): find a patient, the ID check, emergency access with its reason check, the record's own-versus-others' actions, a section not shared, the emergency banner, adding a diagnosis with an ICD-10 check, prescribing through the safety warning to "Prescribe anyway", and the emergency history; axe on each page.
  - Checked in the browser against the real backend as Dr Karim, at desktop width, 390 px and right to left: the shared list matches the seed (Sara, Youssef, Fatma and Ali Mostafa through Nile Valley); Sara's record and her prescriptions (cancel only on his paracetamol); amoxicillin for Sara stopped by the safety check (not overridden); emergency access to Mahmoud for 15 minutes, then shown in his history.
- [x] 3.5 Pharmacy dashboard. Verified 2026-12-20.
  - Pages (`frontend/src/pages/pharmacy/`):
    - Dispense (`/pharmacy`): type the code the patient shows (any case, spaces, O for 0 and I or L for 1, read the same way as the server; the code stays on the page, never in the address). Then that prescription only: the prescriber and dates, the patient to check (name, sex, age), allergy alerts for its medicines, the doctor's notes, and what was given before and where. For each medicine still due, how many to give now (0 if out of stock). The pharmacist must tick that they checked the patient, and also the allergy when there is one. After dispensing, the page says what is still due and is ready for the rest or the next code. A prescription that failed its authenticity check, or is cancelled, expired or fully dispensed, can't be dispensed and says why;
    - History (`/pharmacy/history`): the pharmacy's dispensing register.
  - Backend: `dispensations` on the pharmacist's prescription view (another pharmacy's handovers show the pharmacy only, not its pharmacist or notes) and the `pharmacyDispensations` register (audited as `dispensing_register`). 1 new integration test; 277 backend tests pass.
  - Shared prescription pieces (`frontend/src/record/prescriptions.tsx`) moved out of the doctor's record page. Medicine names now keep a space before the strength for screen readers ("Amoxicillin 500 mg", not "Amoxicillin500 mg").
  - Tests (121 in total, 6 new): code reading, lookup and full dispensing with the patient check, a bad or unknown code, an allergy with its confirmation and a partial dispense, a failed authenticity check, and the register; axe on each page.
  - Checked in the browser against the real backend as Omar Farouk (Lotus Pharmacy), at desktop width, 390 px and right to left: Youssef's partly dispensed prescription typed in lower case with spaces, with the earlier handover and note; Ali Mostafa's aspirin with the life-threatening allergy alert; a partial dispense of Fatma Hassan's levothyroxine (14 of 30); the register matches the seed plus that handover.
- [x] 3.6 Hospital staff dashboard. Verified 2026-12-20.
  - Pages (`frontend/src/pages/hospital/`):
    - Intake (`/hospital`, also reached from the top-bar National ID search): find the patient. Someone who shares with the hospital opens straight away; someone registered but not sharing gets what to ask them; someone not registered gets the registration form. Birth date and sex are read from the National ID and shown, not typed. The patient's in-person agreement must be ticked, and the form says what the hospital gets (personal details, visits, lab results and files for one year) and that the patient can stop it once they sign up;
    - Patients (`/hospital/patients`): who shares with the hospital, and what;
    - Patient record (`/hospital/patients/:id`): only what hospital staff can ever see (personal details with phone and emergency contact, visits, lab results, files). Record a visit naming the attending doctor from the hospital's doctors, upload a document (PDF, PNG or JPEG, checked before sending), edit contact details and blood type;
    - Lab results (`/hospital/lab`): tests ordered at the hospital and waiting for results, oldest first. Entering results (`/hospital/patients/:id/results`, `?order=` for an ordered test, or a new report named by the lab): any number of result lines with unit, normal range and flag, a summary, and the report file; at least one of them. The patient is told.
  - Backend: `hospitalLabOrders` (the lab queue, audited per patient as a lab read; see PERMISSIONS.md). The seed now leaves two tests waiting in the Nile Valley lab (Sara's blood count, Ali Mostafa's troponin). 1 new integration test; 278 backend tests pass.
  - Shared with the doctor's pages, now in `frontend/src/record/`: patient finder, record queries, record dialogs (the visit dialog has a staff mode), section list. A focused field now scrolls clear of the sticky top bar everywhere (`scroll-padding`). "Reference range" is now "Normal range".
  - Tests (133 in total, 12 new): registration with its checks and agreement, opening a shared record, the not-shared message, the staff record and its open order, a visit with the attending doctor, a document upload with file checks, a record no longer shared, the lab queue and its empty state, results for an order (line checks, report upload), a report not ordered here, and a test that already has results; axe on each page.
  - Checked in the browser against the real backend as Mona Records (Nile Valley), at desktop width, 375 px and right to left: registered a new synthetic patient, recorded a visit with Dr Amal, uploaded a synthetic referral letter, added a phone number, entered Sara's blood count and thyroid results with a synthetic report PDF (stored, linked and Sara notified), searched from the top bar for a patient who doesn't share with the hospital.
- [x] 3.7 Admin console. Verified 2026-12-20.
  - Pages (`frontend/src/pages/admin/`):
    - Staff (`/admin`): every account except patients, with role, where they work, status and last sign-in; filter by name or email, role and status (in the page, up to 200 accounts). A warning links to emergency accesses waiting for review. Manage opens the person's details: suspend or deactivate (after a confirmation that says what happens; their sessions end), reactivate, send an invited person a new code, cancel an invitation, and add or remove a doctor's hospitals. An admin can't change their own account's status;
    - Invite (`/admin/invite`): choose the role, then what that role needs (a doctor's specialty, license and hospitals; a staff member's hospital and job title; a pharmacist's pharmacy and license). The person gets a code by email and sets their own password;
    - Hospitals and pharmacies (`/admin/facilities`): hospitals with license, address and departments, pharmacies; add a hospital, a pharmacy or a department;
    - Audit log (`/admin/audit`): every event in words, newest first, 50 at a time; filter by action and dates, and click a person or a patient record to see only theirs (the filters are in the address; patient record ids, never National IDs). Check that the log is intact;
    - Emergency review (`/admin/emergency`): accesses waiting for review, with the doctor's reason, whether it is still open and a link to what they opened in that record since; mark each justified or not justified (notes required for not justified). Reviewed accesses below, with the outcome, notes and reviewer.
  - Backend: `staffAccounts` (accounts with workplaces), `resendStaffInvitation` (audited as `invitation_resent`), and on emergency accesses the doctor's user id, the outcome, notes and reviewer's name; audit events give the person's name. The seed adds Dr Hany Samir (invited, not activated), Dr Karim's emergency access to Fatma Hassan waiting for review, and a Paediatrics department at Delta University. 3 new integration tests; 281 backend tests pass.
  - The placeholder page for unbuilt areas is gone (every role now has its pages). Table headers of columns that don't wrap no longer wrap either.
  - Tests (148 in total, 15 new): the staff list with its filters and review warning, suspending with its confirmation, a new code with the wait message, adding a doctor's hospital, an admin's own account; inviting with each role's checks, and a duplicate account; facilities, adding a pharmacy and a department; audit events in words, filtering by person and patient, removing a filter, the integrity check, the details summary; reviewing an emergency access as not justified; axe on each page.
  - Checked in the browser against the real backend as Hana Mostafa, at desktop width, 375 px and right to left: invited Dr Hany Samir (then sent him a new code after the one-minute wait), suspended and reactivated Rania Desk (she couldn't sign in meanwhile), tried a hospital with an existing license number (refused, nothing added), added Paediatrics at Delta University, reviewed the Step 3.4 test access as not justified, followed "What they opened" to the filtered audit log, loaded older events, and checked the log is intact (370 entries).
- [x] 3.8 End-to-end tests against the seeded backend, accessibility check. Verified 2026-12-20.
  - Playwright tests (`frontend/e2e/`, `npm run e2e`): 16 tests against the real app and API, on their own database (`smart_healthcare_e2e_test`), reset and seeded on every run by `backend/src/scripts/e2eServer.ts`, with their own servers on ports 4100 and 5174 and test-only keys. Codes that would be emailed are written to a file the tests read, so registration and staff activation are tested end to end. Locally they use the installed Edge; CI installs Chromium. Details in TESTING.md.
  - Journeys across roles: sharing, prescribing, dispensing and the patient's notification; emergency access, the patient's access log and the admin's review; hospital registration, a visit, then the patient's own sign-up with the emailed code; an admin's invitation, activation and a first dispense; role redirects and returning to the page asked for.
  - Accessibility: axe-core (WCAG 2.0 and 2.1 A and AA, colour contrast included) on every page of every role at 1280 px and 390 px, and 5 dialogs open; keyboard-only sign-in, the skip link, visible focus, dialog focus and Escape; reflow to 320 px with no sideways scrolling on every signed-in page.
  - Found and fixed (WCAG 2.5.3, label in name): buttons and links whose spoken name didn't contain their visible words, which voice-control users say to click them. "Open record" was announced as "Open the record of …", and likewise "Add department", "Change status", "What they opened" and the audit log's record links. The account button in the top bar showed name and role but was announced as "Account menu for …"; its name is now its visible text plus "account menu", and where the name is hidden at narrow widths it stays for screen readers. No colour-contrast, reflow or keyboard problems were found.
  - CI: `.github/workflows/e2e.yml` runs them on every push and pull request that touches the frontend or backend, and attaches the report and traces when they fail.
  - Also: the test dev server uses its own Vite cache (`VITE_CACHE_DIR`), so it runs beside `npm run dev`. Component tests: 148 pass; backend: 281 pass.

### Notes
- Since 3.4 each role's pages are separate files (up to 17 kB each), but the shared script is 779 kB (215 kB compressed) after 3.7: it holds React, the router, Apollo, the translations and the generated GraphQL documents, which every page needs. Splitting the generated documents per role was not done in 3.8 (it needs a build plugin for the GraphQL code generator); it is still open.
- Testing 3.2 added two synthetic accounts to the development database: patient `test.signup32@demo.test` and hospital staff `test.staff32@demo.test`. `npm run db:seed` does not remove them; reset the database to clear them.
- Testing 3.7 placed the seed's additions (Dr Karim's emergency access to Fatma Hassan, waiting for review, and the Paediatrics department at Delta University), then as Hana Mostafa: invited Dr Hany Samir (two codes emailed, not activated), suspended and reactivated Rania Desk (her sessions ended), and reviewed the Step 3.4 test access to Mahmoud Ibrahim as not justified. `npm run db:seed` on an empty database replaces all of it.
- Testing 3.6 placed the two lab orders the updated seed adds (Sara's blood count by Dr Karim, Ali Mostafa's troponin by Dr Nour), then as Mona Records: registered Nadia Fawzy (synthetic National ID 28807210195027) with a visit, a referral letter and a phone number, and entered Sara's blood count and thyroid results with a report PDF (she was notified). `npm run db:seed` on an empty database replaces all of it.
- Testing 3.5 dispensed 14 of 30 levothyroxine on Fatma Hassan's prescription at Lotus Pharmacy (now partly dispensed, with her notification). `npm run db:seed` replaces it.
- Testing 3.4 added one emergency access by Dr Karim to Mahmoud Ibrahim (15 minutes, reason starting "UI test (Step 3.4)"), with its notification to Mahmoud and an unreviewed entry for the admin. `npm run db:seed` replaces it.
- Testing 3.3 left the 3.2 test patient with one changed and one stopped sharing with Dr Karim (nothing active). Sara's notifications were marked read while testing and set back to unread.
- `npm audit` reports 3 moderate findings in `minimatch` inside the type generator (`@graphql-codegen/cli`). It runs only on the developer's machine and in CI, and is not part of the app sent to browsers. npm's suggested fix downgrades the generator by three major versions, so it is not applied; re-check when the generator updates.
- The design gallery's English strings (about 2 kB) are in the shared translation file, so they ship with the app even though the gallery page itself does not.
- Automated accessibility checks cannot judge everything. 3.8 added automated keyboard and reflow checks; a screen-reader pass (NVDA, and TalkBack on a phone) is still to do, before a release.

**Phase 3 (frontend) is complete.**

## Phase 4 – Clinical workflows
Already built in Phases 2–3: diagnoses, lab orders and results, e-prescriptions with dispensing,
search by National ID and notifications. Phase 4 adds what the requirements still ask for.

Decided 2026-12-20:
- Appointments are requested by the patient and confirmed by the doctor or the hospital desk (no
  published time slots).
- The emergency QR card opens for anyone holding it, without signing in (FR5.1). The patient turns
  it on, chooses what it shows, can revoke it and is told of every scan.
- Medication reminders are in-app notifications. (Email and SMS were planned for Phase 7; on 2026-12-21 the project was kept local, so they are not planned.)

- [x] 4.1 Unified timeline (FR2.1). Verified 2026-12-20.
  - A History tab opens first on the patient's own record, a doctor's view and the hospital desk's view: visits, diagnoses, prescriptions, pharmacy collections, lab orders and results, and files as one list, newest first, grouped by month.
  - Filters: kind of event, hospital or pharmacy, and words (medicine, test, doctor, condition, ICD-10 code). Long histories show 40 events at a time.
  - It is built from the record sections the reader may already see, so consent applies unchanged; a clinician's history says which parts aren't shared.
  - API: diagnoses and prescriptions gain `hospitalName`; prescriptions gain `dispensations` (pharmacist's name and note only for their own pharmacy).
  - Tests: backend 281 pass (93.1% lines, 80.4% branches); frontend 159 component tests pass (event building, filters, the three pages, axe); 16 end-to-end tests pass, including the accessibility sweeps.
  - Checked in the browser on the dev database as Sara (desktop and 375 px phone) and as Dr Karim on Youssef's record. This added record-view entries to the dev audit log, nothing else.
  - Found while checking: in the dev database a handover can be stamped about a second before its prescription, because the prescription time comes from the server's clock and the handover's from the database's (Docker's clock runs slightly behind). The history keeps a handover after its prescription and shows the recorded date. Taking both times from one clock is a fix to make before release (Phase 6).
- [x] 4.2 Emergency QR card (FR1.3, FR5.1). Verified 2026-12-20.
  - Sharing › Emergency card: the patient turns it on, ticks what it shows (name and age, blood type, allergies, long-term conditions, emergency contact) with a live preview, prints it or saves the QR, replaces it (the old QR stops working) or turns it off. The printed card has no personal details on it, only the QR and what to do.
  - `/emergency#<token>` opens for anyone without signing in, allergies first. The token sits after the `#`, so it never reaches a server log; only its hash is stored. Every scan is audited and listed in the patient's access log, and the patient is notified (at most once every 10 minutes).
  - To keep the phone's bottom bar at four items, Shared with, Emergency card and Who viewed are one Sharing section with tabs.
- [x] 4.3 Appointments. Verified 2026-12-20.
  - The patient asks a doctor for a time at one of the doctor's hospitals or their own clinic, with a reason (at least an hour ahead, within 180 days, at most 3 waiting at once), and can cancel until it starts.
  - Doctors (all their appointments) and hospital staff (their hospital's) see requests and bookings: confirm, suggest another time (a note to the patient is required), decline, change the time or cancel, and after the start mark it done or missed. Each side is notified. The clinic sees the patient's name, age and reason only.
- [x] 4.4 Medication reminders. Verified 2026-12-20.
  - On Prescriptions, "Remind me" for each medicine on a current prescription: 1–6 daily times, suggested from how often it is taken, in the patient's time zone. In-app notifications until the course ends, the prescription is cancelled or expires, or the patient stops them.
  - A scheduler in the backend checks every minute and sends each time once; a time missed by more than 30 minutes (server down) is skipped, not sent late.
- [x] 4.5 End-to-end flows, accessibility and docs. Verified 2026-12-20.
  - Migration `0004_phase4_card_appointments_reminders.sql` (additive) was applied to the dev database.
  - Tests: backend 295 pass (93.4% lines, 81.2% branches), including the scheduler and Cairo's summer-time change; frontend 179 component tests pass; 19 end-to-end tests pass, with new journeys for the card (opened by a stranger with no account), appointments across patient, doctor and desk, and reminders, and the accessibility sweep now covering 36 pages and 12 open dialogs at 1280 px and 390 px. Type checks and the production build pass.
  - Fixed while testing: the demo test fixtures gave Sara's emergency contact a phone number the seed doesn't have; they now match the seed (no number, so no call button).
  - Checked in the browser on the dev database: as Sara, the card (on, QR, the public page at 375 px), an appointment request and paracetamol reminders; as Mona, the desk's list at desktop and 390 px (no sideways scrolling). This added the Phase 4 demo records to the dev database to match the seed: Sara's card, her request to Dr Karim (23 Dec, 10:00) and her paracetamol reminders through the UI; Youssef's request to Dr Tarek (confirmed for 26 Dec, 17:30, with the seed's note) and Mahmoud's to Dr Karim (22 Dec, 11:30, confirmed by Mona) through the API as those demo users.
  - Docs: API, PERMISSIONS, AUDIT, DATA_MODEL, SEED, TESTING, README and PRODUCT.
  - To do before release (Phase 6):
    - [x] Rate-limit the public `emergencyCard(token)` query. Guessing a token is not practical (256 bits), but repeated calls cost database work. Done in 6.2.
    - [x] Take timestamps from one clock (see 4.1). Done in 6.2.
    - [x] The shared script is now 822 kB (220 kB compressed), up from 779 kB; splitting it (see Phase 3) is still open. Done in 6.4.
    - [ ] The reminder scheduler runs inside the API process. With more than one server, each would check, and only one sends a given time, so nothing is sent twice; a separate worker would still be tidier. Left as is: the prototype runs one server.

## Phases 6–7
Decided 2026-12-20: Smart HealthCare is a prototype. Phase 5 (AI: symptom checker, AI interaction
check, voice assistant) and Phase 8 (mobile app) are dropped; the web app already works on phones.
The unused AI storage (`symptom_checks`, `interaction_checks.model_version`) and the `ai:*`
permissions were removed (migration `0005_remove_ai.sql`).

- [x] Prototype clean-up, test patients and UI polish. Verified 2026-12-20.
  - AI removed: the `symptom_checks` table, `interaction_checks.model_version` and the `ai:*` permissions (migration `0005_remove_ai.sql`, applied to the dev database after checking both were empty). Safety checks on prescriptions stay rule-based. README, PRODUCT, API, DATA_MODEL and PERMISSIONS no longer mention AI or a mobile app.
  - 100 test patients: `npm run db:seed:patients` adds them on top of the demo data, through the same services as the app (so sharing, notifications and the audit log behave as for real sign-ups). Generated National IDs; the full list is in [TEST_PATIENTS.md](TEST_PATIENTS.md). Added to the dev database (100 added; audit chain intact, 955 entries).
  - UI polish (ui-ux-pro-max review, keeping the current brand):
    - Long patient lists (a doctor's "Shared with you" and the hospital's Patients page) have a count, a filter by name, "Whole record" in place of all eight parts, 20 rows at a time with "Show 20 more", and a no-match message that points to the National ID search.
    - "At a glance" cards at the top of the patient's, doctor's and hospital desk's home pages: requests waiting for a reply, the next appointment, patients sharing; for patients, the next appointment, prescriptions ready to collect and medicine reminders. Each opens the page where it is dealt with.
    - A pointer cursor on everything clickable (buttons, summaries, selects, labels).
  - Tests: backend 298 pass (93.0% lines, 81.3% branches); frontend 186 component tests pass (the new list and cards, with axe); 19 end-to-end tests pass, including the accessibility sweep at 1280 px and 390 px. Type checks and the production build pass.
  - Checked in the browser on the dev database as Dr Karim (55 shared patients: filter, no-match, Show more), Sara (desktop and 390 px, no sideways scrolling) and Mona (intake cards and the hospital list).

- [x] 6 Security and testing. Verified 2026-12-20.
  - 6.1 Authorization matrix (`authzMatrix.int.test.ts`). Every one of the 76 API operations (29 queries, 47 mutations), built from the schema, is called anonymously and as each of the 5 roles. A role is refused exactly when it lacks the operation's permission, with `FORBIDDEN` naming that permission. Anonymous callers reach only the public operations, no call gives an internal error, and a revoked session is refused. A new operation without a rule fails the test. The table is in [PERMISSIONS.md](PERMISSIONS.md).
  - 6.2 OWASP Top 10:2025 pass, written up in [SECURITY.md](SECURITY.md):
    - Rate limits on sign-in, registration and codes, refresh, the public emergency card, National ID and prescription-code look-ups, and uploads. Over a limit, the API answers `RATE_LIMITED` with `retryAfterSeconds`; uploads answer HTTP 429.
    - Request limits (2,000 tokens, 10 levels deep, 20 top-level fields); batching off; CSRF prevention on; unexpected errors masked in production.
    - One clock: every timestamp, and every consent and access window, now comes from the API server's clock. This fixes the handover stamped before its prescription (see 4.1). No migration was needed.
    - `npm audit --omit=dev`: 0 vulnerabilities in the backend and frontend.
    - New optional settings: `RATE_LIMITS`, `TRUST_PROXY`, `DB_POOL_MAX` (see `backend/.env.example`).
  - 6.3 Load test (`npm run load:test`). With 100 signed-in sessions, 95% of answers come within 34 ms (target 300 ms): 98 requests a second, none failed. With no pauses at all, one API process serves 434 requests a second, 95% within 550 ms; above about 440 a second it is CPU-bound. The first run found audited reads queuing on the audit chain's lock (95% within 1,276 ms under stress). Three fixes followed: read entries are now group-committed, two lists audit their patients in parallel, and the database pool grew from 10 to 20 connections. Details are in [TESTING.md](TESTING.md#load-test).
  - 6.4 Accessibility audit and bundle split:
    - The axe sweep now also runs at 320 px and checks that no page scrolls sideways (WCAG 1.4.10). An audit run with axe's best-practice rules added found nothing in the app. It did find a race in the test: after a link click, axe could check a page that was still loading. The test now waits for the address to change.
    - The 822 kB shared script is split. The app's own code is 112 kB (35 kB compressed). React, the router, Apollo, i18n and the GraphQL documents are now separate files, so a new release re-downloads only what changed.
    - A build plugin (`frontend/build/graphqlDocuments.ts`) imports each GraphQL document directly instead of through the code generator's lookup table, which saves 36 kB.
    - The first page still loads about the same compressed total (~220 kB).
    - The production build was checked in the browser (`frontend-build` in `.claude/launch.json`).
    - Not done, for you: a screen-reader pass with NVDA, and TalkBack on a phone.
  - Tests: backend 329 pass (93.5% lines, 83.1% branches); frontend 186 component tests pass; 19 end-to-end tests pass. Type checks and the production build pass.
  - Checked in the browser against the dev database: signed in as patient001 (Aya Abdelrahman) in the dev app and in the production build, and opened her record, emergency card and prescriptions. This added her sign-in sessions and record-view entries to the dev audit log, nothing else. The load test ran only on its own database, `smart_healthcare_load_test`, which is left in place for the next run.
- [x] 7 Final web app, run locally. Verified 2026-12-21.
  - Decided 2026-12-21: no online hosting. The prototype runs on one computer, so deployment, real email/SMS and cloud file storage are not planned (API, SECURITY and code comments updated).
  - One command, no Docker: `npm install`, then `npm run dev` in the project folder (`scripts/dev.mjs`).
    - It starts a PostgreSQL 17 that comes as an npm package (`embedded-postgres`) on port 5433, with its data in `.local/` (git ignores it). The database is UTF-8; Arabic text was round-tripped.
    - The first run creates the database, generates this computer's keys (`.local/config.json`), migrates and adds the demo data and 100 test patients. Later starts take seconds.
    - It starts the API, waits until it answers, then starts the web app and opens the browser. It stops if a port is busy and says which.
    - `npm run demo:reset` rebuilds the data after asking (answering no changes nothing). `npm run dev:docker` uses the Docker database and `backend/.env` as before.
  - Fresh-copy check: only the files git would ship (311, no `.env` or data) were copied to an empty folder; `npm install` (24 s, 513 MB) and `npm run dev` came up in 36 s with a new database, and Sara signed in and saw her record.
  - Demo script for presenting: [DEMO.md](DEMO.md) (about 10 minutes, every role). Every step was checked in the browser.
  - UI: the pharmacy page explains the three steps at the counter until a code is looked up. Picking a demo account on the sign-in page moves focus to Sign in.
  - README: a new "Run it" section first; the Docker and separate-terminals instructions follow for development. SEED.md explains `demo:reset`.
  - The graduation report and the presentation were updated outside the repository (PostgreSQL, no AI or mobile app, local only). The report's sequence diagram image still shows MongoDB and an AI module and has to be redrawn by hand.
  - Tests: backend 329 pass; frontend 187 component tests pass; 19 end-to-end tests pass. Type checks pass.
