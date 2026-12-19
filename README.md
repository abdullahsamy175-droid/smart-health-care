# Smart HealthCare

A unified, National-ID-linked health record platform for patients, doctors, hospitals, pharmacies and administrators.

| Folder | What it is | Status |
|---|---|---|
| `backend/` | Node 22+ · Express 5 · Apollo Server 6 (GraphQL) · TypeScript · Drizzle ORM · PostgreSQL | In progress (Phase 2) |
| `frontend/` | React · TypeScript · Vite · Tailwind · Apollo Client | Phase 3 |
| `ai-service/` | Python FastAPI (drug interactions, symptom checker) | Phase 5 |

Progress is tracked in [docs/PROGRESS.md](docs/PROGRESS.md).

## Prerequisites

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
| `npm run admin:create -- --email … --name "…"` | Create the first admin of a real installation ([docs/SEED.md](docs/SEED.md)) |
| `npm run audit:verify` | Check the audit log's hash chain for tampering |
| `npm test` | All tests (needs the Postgres container running) |
| `npm run test:unit` / `test:integration` | Only unit tests / only database tests |
| `npm run test:coverage` | All tests plus a coverage report (`backend/coverage/index.html`) |

Integration tests use a separate database, `smart_healthcare_test`, which is dropped, recreated and migrated on every run. Your development data is never touched. GitHub Actions runs the same checks on every push; see [docs/TESTING.md](docs/TESTING.md).

The API is described in [docs/API.md](docs/API.md); sign-in details in [docs/AUTH.md](docs/AUTH.md); roles and consent in [docs/PERMISSIONS.md](docs/PERMISSIONS.md); the audit log in [docs/AUDIT.md](docs/AUDIT.md). In development, the email verification code is printed in the server log.

## Data rules

Synthetic data only. Never put real National IDs or patient data in the database, seeds, tests or screenshots.
