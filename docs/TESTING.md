# Smart HealthCare – Testing

## Running the tests

```powershell
cd backend
npm test                  # everything (needs the Postgres container running)
npm run test:unit         # no database needed, a few seconds
npm run test:integration  # against the throwaway test database
npm run test:coverage     # everything, plus a coverage report in backend/coverage/index.html
```

Integration tests never touch your development data. They use a separate database,
`smart_healthcare_test`, on the same server. It is dropped, recreated and migrated at the start of
every run, and emptied before each test. A safety check refuses to drop any database whose name
doesn't end in `_test`.

Tests use fixed, test-only keys (in `backend/vitest.config.ts`) and synthetic people only. Uploaded
test files go to a temporary folder, which is emptied on every run.

## What is covered

329 tests, verified 2026-12-20. Coverage: 93.5% of lines, 83.1% of branches, 96.6% of functions.

| Area | Tests check |
|---|---|
| National ID and crypto | 14-digit format, birth date, gender and governorate parsing, Arabic digits; AES-256-GCM round trip, wrong key, tampered data; blind index lookup |
| Sign-in and sessions | Registration, email codes (expiry, 5-attempt lock, resend limit), login lockout, identical errors for unknown email and wrong password, forged or expired tokens, refresh-token rotation and reuse detection, idle and absolute timeouts, logout everywhere, suspended accounts |
| Roles and consent | The full role × permission matrix; consent per section, per grantee, with expiry and revocation; role caps (a pharmacy never reads diagnoses); emergency access; a consent stays valid across a backwards step of the clock |
| Audit chain | Links, concurrency (40 writers), group commit (300 entries at once, mixed with entries inside transactions; one bad entry fails only its own caller), and detection of edited, re-hashed, deleted, inserted and cut-off entries; database triggers refuse UPDATE and DELETE |
| Security (Phase 6) | Every one of the 76 API operations called anonymously and as each of the 5 roles: allowed exactly when the role has the permission, `UNAUTHENTICATED` or `FORBIDDEN` naming the permission otherwise, never an internal error. Rate limits (aliases counted, uploads answer 429), request size, depth and breadth limits, no batching, CSRF prevention, security headers, CORS, cookie flags, errors masked in production, one clock. See [SECURITY.md](SECURITY.md) |
| Records API | Each section checked and audited separately, exact National ID search, intake with attested consent, patients' access log |
| Clinical | Visits, diagnoses, allergies, conditions, lab orders and results; who may write what |
| Prescriptions | Allergy and duplicate checks, audited override, pharmacy code lookup, partial dispensing, refusal of cancelled, expired and tampered prescriptions |
| Files | Upload and download over real HTTP, consent per category, fake file types, size limit, files altered on disk, no orphan files |
| Emergency card, appointments, reminders | The public card shows only what the patient chose, is audited and notifies the patient at most every 10 minutes; replaced and revoked cards stop working; bad tokens. Appointment requests and their limits, the clinic's confirm, move (note required), decline and outcome, and who sees which. Reminder times and validation, refusal for a cancelled prescription, the scheduler sending each time once, skipping stale times and ending with the course; time-zone maths across Cairo's summer time |
| Administration | Staff invitations, suspension and reactivation, hospital membership changing a doctor's access immediately, user and audit search |
| Commands | `admin:create`, `audit:verify` and `db:seed`, run as real processes, with their exit codes |
| Demo seed | Builds the whole demo world through the services, every account signs in, the audit chain verifies |
| Test patients | `db:seed:patients`: 100 valid, unique, generated National IDs that match each birth date and sex and differ from the demo ones; refuses without the demo world; a rerun adds nothing; a test patient signs in and has their record; staff bells aren't flooded; the audit chain verifies |

**Not covered automatically:**
- `src/server.ts`, which only starts the process; the dev-server checks at the end of each step exercise it.
- `src/scripts/e2eServer.ts`, which starts the end-to-end backend; the end-to-end tests exercise it.
- `src/scripts/loadTest.ts`, the load test below, run with `npm run load:test`.
- The "database disconnected" branch of `health`.
- Branches that only run in production, such as refusing to send codes without a real email provider.

## End-to-end and accessibility tests

```powershell
cd frontend
npm run e2e          # about 3 minutes; needs the Postgres container running
npm run e2e:report   # the last run's report, with a trace of any failure
```

These drive the real app in a browser against the real API. They start their own backend on port
4100 with its own database, `smart_healthcare_e2e_test`, dropped, migrated and filled with the demo
seed on every run (`backend/src/scripts/e2eServer.ts`), and their own app on port 5174. So they run
beside `npm run dev` without touching development data. The backend uses fixed, test-only keys,
never the ones in `backend/.env`. Codes that would be emailed are written to a file the tests read
(in the system temp folder, `smart-healthcare-e2e`). Locally the tests use the installed Microsoft
Edge, so nothing is downloaded. CI installs Playwright's Chromium.

19 tests in `frontend/e2e/`, verified 2026-12-20:

| File | Checks |
|---|---|
| `journeys.e2e.ts` | Across roles: a patient shares with a doctor, who prescribes; the pharmacist dispenses from the code and the patient is told. A doctor uses emergency access; the patient sees it in their access log and an admin reviews it. The hospital registers a new patient and records a visit; the patient signs up with the same National ID, confirms the emailed code and finds the visit. An admin invites a pharmacist, who activates the account and dispenses. A stranger with no account opens a patient's emergency QR link; the patient sees the scan and turns the card off, and the link stops working. A patient asks for an appointment; the doctor suggests another time and the hospital desk confirms another request; the patient sees both. A patient sets medicine reminders, changes them and stops them. Pages of another role redirect home; after signing in, people return to the page they asked for; a wrong password is refused |
| `a11y.e2e.ts` | axe-core, WCAG 2.0 and 2.1 A and AA rules including colour contrast, on every page of every role at 1280 px, 390 px and 320 px, signed in against the seed: 36 pages and 12 open dialogs, including the public emergency card. At each width the page must not scroll sideways (WCAG 1.4.10). `A11Y_BEST_PRACTICE=1` adds axe's best-practice rules; the Phase 6 audit ran with them and found nothing |
| `keyboard.e2e.ts` | Signing in with the keyboard alone; the skip link; a visible focus outline on each stop; a dialog keeps focus, closes on Escape and returns focus to its button; every signed-in page reflows to 320 px without scrolling sideways |
| `smoke.e2e.ts` | Each role signs in to its own home and out again |

The tests run one at a time, in file order, because they share the seeded database and change it.
Each run starts from a fresh seed. Automated checks find only some accessibility problems: a
screen-reader pass with NVDA is still worth doing before a release.

## Load test

```powershell
cd backend
npm run load:test                 # 100 sessions for 60 s; about 2 minutes with the set-up
npm run load:test -- --think 0    # stress: no pause between requests
```

Options: `--sessions` (100), `--seconds` (60), `--think` (2000), `--port` (4200).

The script (`backend/src/scripts/loadTest.ts`) works as follows:
- It recreates its own database, `smart_healthcare_load_test`, and fills it with the demo seed and the 100 test patients. Like the other test databases, a name that doesn't end in `_test` is refused.
- It starts the API as a separate process, in production mode, with test-only keys and rate limits off, since every session comes from one address.
- It signs in 100 sessions: 70 patients, 20 doctors, 6 hospital staff and 4 pharmacists.
- Each session sends, in turn, the queries its pages send, taken from the app's own documents (`frontend/src/gql`). It pauses a random 0–2 s between requests, about one action a second per person, which is brisker than real use.
- The first 5 seconds are a warm-up and are not counted.
- The run fails if 95% of answers don't come within 300 ms, or if any request fails.

Results on 2026-12-20, on the development machine (16 logical cores, Windows 11, PostgreSQL 17 in
Docker on WSL, the load generator on the same machine):

| Run | Requests a second | Median | 95% within | 99% within | Slowest | Failed |
|---|---|---|---|---|---|---|
| 100 sessions (the requirement) | 98 | 8 ms | **34 ms** | 64 ms | 135 ms | 0 |
| Stress: 100 sessions, no pauses | 434 | 176 ms | 550 ms | 787 ms | 1,300 ms | 0 |

**What the first run found.** With no pauses, 95% within was 1,276 ms at 158 requests a second.
Every audited read opened its own transaction and locked the audit chain, so reads waited for each
other. Three changes fixed it:
- Read entries are now group-committed: entries that arrive together share one lock and one insert. Entries that go with a change are still written in that change's transaction.
- The doctor's prescription list and the lab queue now audit their patients in parallel, not one by one.
- The API now keeps up to 20 database connections instead of 10 (`DB_POOL_MAX`).

**Capacity.** In the stress run, the API process uses one full CPU core, because Node runs
JavaScript on one thread. A CPU profile splits the time like this:
- about 30% building SQL text in Drizzle;
- 13% writing to sockets;
- the rest spread over GraphQL, the PostgreSQL driver and token checks.

Above about 440 requests a second, requests queue. That is the load of 100 people each opening more
than four pages a second. Serving more needs several API processes behind a load balancer, and they
would need the shared rate-limit store listed in [SECURITY.md](SECURITY.md).

## Continuous integration

`.github/workflows/backend.yml` runs on every push to `main`, and on every pull request, that
touches the backend. Each run uses a fresh PostgreSQL 17 database, and the run fails if any of
these steps fails:

1. Install exactly what `package-lock.json` lists (`npm ci`).
2. Type check and build.
3. Check that the migrations match the schema. A schema change without `npm run db:generate` fails.
4. Apply every migration to an empty database.
5. Run all tests with coverage. The run fails if coverage drops below the floor in
   `vitest.config.ts` (90% of lines, 78% of branches). Raise the floor as coverage grows; never
   lower it to make a change pass.

The coverage report is attached to each run as a downloadable artifact.

`.github/workflows/frontend.yml` checks that the generated GraphQL types match the API schema, then
type checks, runs the component tests and builds. `.github/workflows/e2e.yml` runs the end-to-end
and accessibility tests on a fresh PostgreSQL 17 database whenever the frontend or backend changes;
when they fail, the report and traces are attached to the run.

## When tests fail locally

- **Every integration test fails or hangs:** the database isn't reachable. Check that it answers:

  ```powershell
  docker exec smart-healthcare-db pg_isready -U postgres
  ```

  On this machine, Docker Desktop's engine has frozen during long test runs and stopped answering
  any command. Restarting Docker Desktop alone didn't fix it. What worked was `wsl --shutdown`
  followed by starting Docker Desktop again. Note that `wsl --shutdown` also stops any other WSL
  distros that are running. One suspect is WSL's mirrored networking (`networkingMode=mirrored` in
  `%USERPROFILE%\.wslconfig`), which is known to destabilise Docker Desktop. It is not confirmed.
- **A test passes alone but fails in the full run:** tests share one database, one file at a time.
  Look for data left behind that `resetDatabase()` in `src/test/helpers.ts` doesn't clear.
