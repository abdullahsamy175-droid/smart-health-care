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
- [ ] 2.6 Audit hash chain
- [ ] 2.7 GraphQL modules and uploads
- [ ] 2.8 Synthetic seed data
- [ ] 2.9 Automated tests

### Notes
- Apollo Server 6 (current) requires Node 22.18+, so the backend targets Node 22+ instead of Node 20.
- `.env` loading uses Node's built-in `process.loadEnvFile`, so there is no dotenv dependency.
- Passwords use `bcryptjs` (same bcrypt algorithm, pure JavaScript) because the native `bcrypt` package needs install scripts that npm blocks here.
- Until Step 2.6, `recordAudit` only writes to the server log; the calls are already in place.
- Verification codes are printed to the dev server log (`DEV ONLY: one-time code`). A real email/SMS provider is chosen in Phase 7; production refuses to start sending until one is configured.
- Known limitation: linking a self-registration to a hospital-created record by National ID needs identity proofing before real use.

## Phases 3–8
- [ ] Frontend
- [ ] Clinical features
- [ ] AI
- [ ] Security/testing
- [ ] Final web app
- [ ] Mobile
