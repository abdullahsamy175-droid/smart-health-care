# Smart HealthCare

A unified, National-ID-linked health record platform for patients, doctors, hospitals, pharmacies and administrators.

| Folder | What it is | Status |
|---|---|---|
| `backend/` | Node 22+ · Express 5 · Apollo Server 6 (GraphQL) · TypeScript · Drizzle ORM · PostgreSQL | Done (Phase 2) |
| `frontend/` | React 19 · TypeScript · Vite · Tailwind 4 · Apollo Client 4 · React Router | Done (Phases 3–4) |

This is a prototype for a graduation project, with synthetic data only. It runs on your own
computer; it isn't hosted online. It has no AI features and no separate mobile app; the web app
works on phones.

Progress is tracked in [docs/PROGRESS.md](docs/PROGRESS.md). To present it, follow the
10-minute walkthrough in [docs/DEMO.md](docs/DEMO.md).

## Run it

You need only **Node.js 22.18 or newer** ([nodejs.org](https://nodejs.org), the LTS version).
No Docker and no separate database: a PostgreSQL server comes with the project's packages.

In a terminal, in the project folder:

```powershell
npm install
npm run dev
```

`npm install` downloads everything once (about 500 MB including the database; a minute or two on
a fast connection).
`npm run dev` then:

1. starts the database (the first time, it creates it in `.local/` and adds the demo data and
   100 test patients, which takes about a minute)
2. starts the API on port 4000 and the web app on port 5173
3. opens <http://localhost:5173> in your browser

Sign in with any account from the **Demo accounts** list on the sign-in page; every one uses the
password `Demo-Health-2026`. Press **Ctrl+C** to stop everything.

| Command | Does |
|---|---|
| `npm run dev` | Start the app (and the database). Your data is kept between runs |
| `npm run demo:reset` | Delete all data and add the demo data again. Asks first; stop the app before running it |
| `npm run dev:docker` | The same, but with the Docker database below and `backend/.env` |

The database, uploaded files and this computer's generated keys are in `.local/`, which is never
committed. Deleting that folder starts again from scratch.

If a port is already in use, `npm run dev` says which one and stops: close the other program (or
another copy of the app) and run it again.

## Developing: run the parts separately

The rest of this page is for working on the code: the database in Docker, and the backend and
frontend in their own terminals.

### Prerequisites

- Node.js 22.18 or newer
- Docker Desktop (for the local PostgreSQL database)

## 1. Start PostgreSQL (first time only)

```powershell
docker run -d --name smart-healthcare-db -e POSTGRES_PASSWORD=YOUR_PASSWORD -e POSTGRES_DB=smart_healthcare -p 5432:5432 -v smart-healthcare-pgdata:/var/lib/postgresql/data --restart unless-stopped postgres:17
```

After that it starts with Docker. Check it with:

```powershell
docker exec -it smart-healthcare-db psql -U postgres -d smart_healthcare -c "select 1;"
```

## 2. Run the backend

```powershell
cd backend
copy .env.example .env   # then fill in DATABASE_URL and the secrets
npm install
npm run db:migrate       # creates all tables (safe to re-run)
npm run db:seed          # optional: synthetic demo data and accounts (empty database only)
npm run dev
```

Open http://localhost:4000/graphql (Apollo Sandbox) and run:

```graphql
{ health { status database uptimeSeconds timestamp } }
```

`database` should be `connected`.

### Backend scripts

| Script | Does |
|---|---|
| `npm run dev` | Start with reload on save |
| `npm run typecheck` | TypeScript check |
| `npm run build` / `npm start` | Compile to `dist/` and run it |
| `npm run db:generate` / `db:migrate` | Create a migration from schema changes / apply pending migrations |
| `npm run db:studio` | Browse the database |
| `npm run db:seed` | Fill an empty development database with synthetic demo data ([docs/SEED.md](docs/SEED.md)) |
| `npm run db:seed:patients` | Add 100 synthetic test patients on top of the demo data ([docs/TEST_PATIENTS.md](docs/TEST_PATIENTS.md)) |
| `npm run admin:create -- --email … --name "…"` | Create the first admin of a real installation ([docs/SEED.md](docs/SEED.md)) |
| `npm run audit:verify` | Check the audit log's hash chain for tampering |
| `npm run schema:export` | Write `schema.graphql`, which the frontend's types are generated from (run after changing the API) |
| `npm test` | All tests (needs the Postgres container running) |
| `npm run test:unit` / `test:integration` | Only unit tests / only database tests |
| `npm run test:coverage` | All tests plus a coverage report (`backend/coverage/index.html`) |
| `npm run load:test` | 100 signed-in sessions against a throwaway database; checks that 95% of answers take under 300 ms ([docs/TESTING.md](docs/TESTING.md#load-test)) |

Integration tests use a separate database, `smart_healthcare_test`, which is dropped, recreated and migrated on every run. Your development data is never touched. GitHub Actions runs the same checks on every push; see [docs/TESTING.md](docs/TESTING.md).

The API is described in [docs/API.md](docs/API.md); sign-in details in [docs/AUTH.md](docs/AUTH.md); roles and consent in [docs/PERMISSIONS.md](docs/PERMISSIONS.md); the audit log in [docs/AUDIT.md](docs/AUDIT.md). In development, the email verification code is printed in the server log.

## 3. Run the frontend

Start the backend first (step 2), then in a second terminal:

```powershell
cd frontend
npm install
npm run dev
```

Open http://localhost:5173: it shows the sign-in page. To check the connection on its own, open
http://localhost:5173/status, which should say **Server connected. Database: connected.**

**Signing in during development:** the sign-in page has a "Demo accounts" list (development builds
only) that fills in a seeded account (`npm run db:seed` in `backend/`, password
`Demo-Health-2026`). Each role lands on its own home: `/patient`, `/doctor`, `/pharmacy`,
`/hospital` or `/admin`. To try registration (`/register`) or staff activation (`/activate`), read
the 6-digit code from the backend terminal: no email is sent in development.

In development the app and the API share one address: Vite forwards `/graphql` and `/api` to the
backend on port 4000. The sign-in cookie is restricted to the same site, so this is what lets it
work exactly as it will behind one domain in production. Set `API_URL` to use a backend elsewhere.

### Frontend scripts

| Script | Does |
|---|---|
| `npm run dev` | Start with instant reload |
| `npm run typecheck` | TypeScript check |
| `npm run build` / `npm run preview` | Type check and build to `dist/` / serve the build |
| `npm run codegen` | Regenerate `src/gql/` (typed queries) from `backend/schema.graphql` |
| `npm test` / `npm run test:watch` | Component tests (no backend needed) |
| `npm run e2e` / `npm run e2e:report` | End-to-end and accessibility tests against the real backend (needs the Postgres container; see [docs/TESTING.md](docs/TESTING.md)) / open the last report |

**After changing the API:** run `npm run schema:export` in `backend/`, then `npm run codegen` in
`frontend/`, and commit both. CI fails if either is out of date.

**Text:** every visible string lives in `frontend/src/i18n/en.ts` and is shown through `t('…')`,
with misspelled keys caught by the type check. Arabic can be added as `ar.ts` with the same keys;
the page then switches to right-to-left on its own. Use direction-neutral Tailwind classes
(`ms-`, `me-`, `ps-`, `pe-`, `start-`, `end-`) instead of left/right; a test fails on any
left/right class.

**Sign-in:** the access token is kept in memory only (never in browser storage); after a reload
the app gets a new one with the httpOnly refresh cookie. It signs out after 30 minutes without a
click, key press or scroll in any tab, with a warning two minutes before. Tabs share one session:
signing out in one signs out all. Details in [docs/AUTH.md](docs/AUTH.md).

**Design system:** colours, type and spacing are Tailwind tokens in `frontend/src/styles.css`
(described in [DESIGN.md](DESIGN.md)), and the shared components are in `frontend/src/ui/`. Open
http://localhost:5173/design while `npm run dev` runs to see every component with synthetic data,
switch the role's navigation, and preview right-to-left. That page exists only in development.
Fonts (Noto Sans and Noto Sans Arabic) are bundled with the app; nothing loads from outside.

**Patient portal** (sign in as Sara Ali from the demo list):

| Page | Shows |
|---|---|
| `/patient` | My record: identity, allergy and condition alerts, a History tab with every event in one list (filter by kind, place and words), contact details (editable), visits, diagnoses, lab results (PDF download), allergies, long-term conditions, files |
| `/patient/sharing` | Who can see which parts of the record; share with a doctor, hospital or pharmacy, change what they see or until when, stop sharing; past sharing |
| `/patient/emergency-card` | Turn on an emergency QR card, choose what it shows, print it, replace or turn it off; a preview of what someone who scans it sees |
| `/patient/access-log` | Who else opened or added to the record, when, and what allowed it; emergency access and card scans are called out |
| `/patient/appointments` | Ask a doctor for an appointment (at one of their hospitals or their own clinic); upcoming and past appointments, with the clinic's replies; cancel |
| `/patient/prescriptions` | Codes to show at a pharmacy, then past prescriptions with what was collected; set daily reminder times for each current medicine |
| `/emergency#…` | What the emergency QR opens, for anyone and without signing in: only what the patient chose to show |
| `/notifications` | Every role's notifications; opening the page marks them read. The bell's count is re-checked on each page change, never on a timer, so an idle tab still signs out after 30 minutes |

**Doctor dashboard** (sign in as Dr Karim Fathy or Dr Amal Hassan from the demo list; National IDs
to search are in [docs/SEED.md](docs/SEED.md)):

| Page | Shows |
|---|---|
| `/doctor` | Find a patient by National ID (also from the top bar); everyone who shares their record with you |
| `/doctor/patients/:id` | The record you may see: its history, alerts, visits, diagnoses, prescriptions, labs, allergies, conditions, files; record a visit, add a diagnosis |
| `/doctor/patients/:id/prescribe` | Write a prescription with allergy and duplicate warnings; the server's safety check can be overridden only with a reason |
| `/doctor/appointments` | Requests waiting for a reply and booked appointments, at your hospitals and your own clinic: confirm, suggest another time, decline; afterwards mark done or missed |
| `/doctor/prescriptions` | Prescriptions you wrote, with cancel while not collected |
| `/doctor/emergency` | Open a record without consent in an emergency, with a reason and a time limit; your past uses and their review |

**Pharmacy dashboard** (sign in as Omar Farouk from the demo list; `npm run db:seed` prints
prescription codes to try):

| Page | Shows |
|---|---|
| `/pharmacy` | Type the code the patient shows: that prescription only, the patient to check, allergy alerts, what was given before; dispense all or part |
| `/pharmacy/history` | Your pharmacy's dispensing register, newest first |

**Hospital staff dashboard** (sign in as Mona Records or Ahmed Lab, Nile Valley, from the demo list):

| Page | Shows |
|---|---|
| `/hospital` | Find a patient by National ID; register someone not yet registered, with their in-person agreement |
| `/hospital/appointments` | Requests and bookings for the hospital's doctors, with the same replies as a doctor's list |
| `/hospital/patients` | Patients who share their record with the hospital |
| `/hospital/patients/:id` | Their history, visits, lab results and files; record a visit, upload a document, edit contact details |
| `/hospital/lab` | Tests ordered at the hospital and waiting for results; enter results and attach the lab's report |

**Admin console** (sign in as Hana Mostafa, `admin@demo.test`, from the demo list):

| Page | Shows |
|---|---|
| `/admin` | Staff accounts with where they work; suspend, deactivate or reactivate an account, send an invited person a new code, cancel an invitation, change a doctor's hospitals. A warning when emergency accesses wait for review |
| `/admin/invite` | Invite a doctor, hospital staff member, pharmacist or administrator; they get a code by email and set their own password |
| `/admin/facilities` | Hospitals with their departments, and pharmacies; add a hospital, pharmacy or department |
| `/admin/audit` | The audit log by person, patient record, action and dates; check that the log is intact |
| `/admin/emergency` | Emergency accesses waiting for review, with the doctor's reason and what they opened; mark each justified or not, with notes |

## Data rules

Synthetic data only. Never put real National IDs or patient data in the database, seeds, tests or screenshots.
