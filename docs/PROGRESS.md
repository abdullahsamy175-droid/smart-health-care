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
- Verification codes are printed to the dev server log (`DEV ONLY: one-time code`). A real email/SMS provider is chosen in Phase 7; production refuses to start sending until one is configured.
- Known limitation: linking a self-registration to a hospital-created record by National ID needs identity proofing before real use.
- Prescription safety rules are deterministic for now: drug allergy, duplicate in the prescription, and already on an active prescription. Drug–drug interactions need a data source and come with the AI phase.
- Uploaded files are on local disk (`backend/uploads`, which git ignores) until deployment (Phase 7).
- Deferred to their phases: appointments, the emergency QR card, AI features, anonymised statistics.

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
- [ ] 3.3 Patient portal: my record, consents (grant, limit, revoke), who viewed my record, notifications
- [ ] 3.4 Doctor dashboard: find a patient by National ID, unified record, visits and diagnoses, prescribing with safety warnings, emergency access
- [ ] 3.5 Pharmacy dashboard: look up a prescription code, check the patient, dispense fully or partly
- [ ] 3.6 Hospital staff dashboard: patient intake, lab orders and results, file uploads
- [ ] 3.7 Admin console: staff invitations, accounts, hospitals and pharmacies, audit search, emergency-access review
- [ ] 3.8 End-to-end tests against the seeded backend, accessibility check

### Notes
- The build is one 623 kB script (193 kB compressed) after 3.2 (544 kB after 3.1). Each dashboard will load separately (code splitting) as the screens are built in 3.3–3.7.
- Testing 3.2 added two synthetic accounts to the development database: patient `test.signup32@demo.test` and hospital staff `test.staff32@demo.test`. `npm run db:seed` does not remove them; reset the database to clear them.
- `npm audit` reports 3 moderate findings in `minimatch` inside the type generator (`@graphql-codegen/cli`). It runs only on the developer's machine and in CI, and is not part of the app sent to browsers. npm's suggested fix downgrades the generator by three major versions, so it is not applied; re-check when the generator updates.
- The design gallery's English strings (about 2 kB) are in the shared translation file, so they ship with the app even though the gallery page itself does not.
- Automated accessibility checks cannot judge everything. A screen-reader pass (NVDA, and TalkBack on a phone) is planned for 3.8.

## Phases 4–8
- [ ] Clinical features
- [ ] AI
- [ ] Security/testing
- [ ] Final web app
- [ ] Mobile
