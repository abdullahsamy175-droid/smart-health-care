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

271 tests, verified 2026-12-19. Coverage: 92.7% of lines, 80.2% of branches, 96.0% of functions.

| Area | Tests check |
|---|---|
| National ID and crypto | 14-digit format, birth date, gender and governorate parsing, Arabic digits; AES-256-GCM round trip, wrong key, tampered data; blind index lookup |
| Sign-in and sessions | Registration, email codes (expiry, 5-attempt lock, resend limit), login lockout, identical errors for unknown email and wrong password, forged or expired tokens, refresh-token rotation and reuse detection, idle and absolute timeouts, logout everywhere, suspended accounts |
| Roles and consent | The full role × permission matrix; consent per section, per grantee, with expiry and revocation; role caps (a pharmacy never reads diagnoses); emergency access; a consent stays valid across a backwards step of the database clock |
| Audit chain | Links, concurrency (40 writers), and detection of edited, re-hashed, deleted, inserted and cut-off entries; database triggers refuse UPDATE and DELETE |
| Records API | Each section checked and audited separately, exact National ID search, intake with attested consent, patients' access log |
| Clinical | Visits, diagnoses, allergies, conditions, lab orders and results; who may write what |
| Prescriptions | Allergy and duplicate checks, audited override, pharmacy code lookup, partial dispensing, refusal of cancelled, expired and tampered prescriptions |
| Files | Upload and download over real HTTP, consent per category, fake file types, size limit, files altered on disk, no orphan files |
| Administration | Staff invitations, suspension and reactivation, hospital membership changing a doctor's access immediately, user and audit search |
| Commands | `admin:create`, `audit:verify` and `db:seed`, run as real processes, with their exit codes |
| Demo seed | Builds the whole demo world through the services, every account signs in, the audit chain verifies |

**Not covered automatically:**
- `src/server.ts`, which only starts the process; the dev-server checks at the end of each step exercise it.
- The "database disconnected" branch of `health`.
- Branches that only run in production, such as refusing to send codes without a real email provider.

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
