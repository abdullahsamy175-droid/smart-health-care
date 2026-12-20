# Smart HealthCare – Security review (Phase 6)

Smart HealthCare is a graduation prototype. Everything in it is synthetic, and it is not cleared
for real patient data. This page records what the Phase 6 security pass checked, against the
[OWASP Top 10:2025](https://top10.owasp.org/2025/), and what is still open before any real use.

Each control is backed by an automated test. All of them run with `npm test` in `backend/`.

## A01 Broken access control

| Control | Test |
|---|---|
| Every API operation needs a set permission. Roles without it get `FORBIDDEN` naming it; anonymous callers get `UNAUTHENTICATED`. The table is in [PERMISSIONS.md](PERMISSIONS.md#operations-which-permission-each-api-call-needs). | `authzMatrix.int.test.ts`: all 76 operations (29 queries, 47 mutations) × anonymous and 5 roles. A new operation without a rule fails the test. |
| Patient data also needs consent, cut down to the role's cap (layer 2). Admins never see records. | `policy.test.ts` (full matrix), `policy.int.test.ts`, `records.int.test.ts` |
| Acting on a consent, appointment, reminder, diagnosis, prescription or notification needs it to be the caller's own. | `records`, `clinical`, `engagement`, `admin` integration tests |
| File downloads follow consent for the file's category. | `clinical.int.test.ts` (files) |
| No server-side requests are made to addresses a user supplies (SSRF). | — (no such feature) |

## A02 Security misconfiguration

| Control | Test |
|---|---|
| Helmet headers (HSTS, `nosniff`, frame and referrer policy); `X-Powered-By` removed; strict CSP in production. | `security.int.test.ts` |
| CORS answers only the app's own origin, with credentials. | `security.int.test.ts` |
| Apollo's CSRF prevention is on: simple cross-site requests are refused. Batched requests are off. | `security.int.test.ts` |
| Introspection and the Sandbox are off in production. | Configuration in `app.ts` |
| Configuration is validated at start-up. Secrets come only from the environment and are never logged. | `env.ts` |

## A03 Software supply chain failures

- `npm audit --omit=dev` finds **0 vulnerabilities** in what the backend and frontend ship (checked 2026-12-20).
- Developer tools have 7 moderate advisories: esbuild inside `drizzle-kit` (backend) and minimatch inside the GraphQL code generator (frontend). Neither runs in the deployed app. The suggested fixes downgrade those tools by several major versions, so they are not applied.
- `package-lock.json` pins every version, and CI installs with `npm ci`.

## A04 Cryptographic failures

- National IDs are encrypted with AES-256-GCM and found through an HMAC-SHA256 blind index. They never appear in URLs or logs. See [DATA_MODEL.md](DATA_MODEL.md) and `crypto.test.ts`.
- Passwords are hashed with bcrypt (cost 12).
- Access tokens are HS256 JWTs. The algorithm, issuer and audience are pinned when verifying.
- Refresh tokens are random and stored only as hashes.
- Emergency-card tokens are 256 bits, stored as hashes, and sent only after the `#` of the link.

## A05 Injection

- Every database query goes through Drizzle with bound parameters. No raw SQL is built from input (there is no `sql.raw`), and searches escape `%` and `_`.
- All input is validated with Zod before use.
- Uploaded files are checked by their content (PDF, PNG, JPEG), not their declared type. They are always downloaded as attachments, with `nosniff` and a sandboxing CSP. File names are cleaned.

## A06 Insecure design (resource exhaustion)

**Rate limits** (`src/lib/rateLimit.ts`). Over the limit, the API answers `RATE_LIMITED` with `retryAfterSeconds`; file uploads answer HTTP 429 with `Retry-After`.

| Rule | Limit | Counted per |
|---|---|---|
| Sign in, verify email, activate account, change password | 20 a minute | IP address (user for password change) |
| Register, resend a code | 10 in 10 minutes | IP address |
| Refresh session | 60 a minute | IP address |
| Open an emergency card | 30 a minute | IP address |
| Find a patient by National ID, look up a prescription code | 60 a minute | user |
| Upload a file | 30 a minute | user |

Each alias in a request counts as a separate call. Aliased logins run one at a time, and the first
wrong password ends the request.

**Request limits** (`src/graphql/limits.ts`):

| Limit | Value | Room for the app |
|---|---|---|
| Size | at most 2,000 lexical tokens | The app's largest query is about 390 |
| Depth | at most 10 levels | The app uses 5 at most |
| Breadth | at most 20 top-level fields, aliases included | The app uses 3 at most |

JSON bodies are capped at 1 MB and uploads at 10 MB. Tested in `security.int.test.ts` and `rateLimit.test.ts`.

**Capacity.** With 100 signed-in sessions the API answers 95% of requests within 34 ms. One API
process handles about 440 requests a second before requests start to queue. See the load test in
[TESTING.md](TESTING.md#load-test).

## A07 Authentication failures

- An account locks for 15 minutes after 5 wrong passwords, on top of the per-address limit above.
- Sign-in takes the same time whether or not the account exists.
- Email codes are single-use, expire, and allow few tries.
- Sessions end after 30 minutes idle and 7 days at most.
- Refresh tokens rotate on every use. Reusing an old one ends every session of that user.
- Changing a password signs out the other sessions.
- The refresh cookie is `HttpOnly`, `SameSite=Strict`, `Secure` in production, and sent only to `/graphql`.

See [AUTH.md](AUTH.md), `auth.int.test.ts` and `security.int.test.ts`.

## A08 Software or data integrity failures

- The audit log is a SHA-256 hash chain. Each entry is written in the same transaction as the change, and the table refuses updates and deletes. Read entries, which have no change to go with, are group-committed (Phase 6.3): those arriving together share one lock on the chain. Every request still waits until its own entry is committed before it answers. `npm run audit:verify` and the admin console find edited, deleted or inserted entries. See [AUDIT.md](AUDIT.md).
- Stored files carry a hash, and a file changed on disk is refused.
- **One clock** (fixed in Phase 6). Every timestamp now comes from the API server's clock, and consent and access windows are checked against the same clock. Before, some rows took the database's time instead. In the dev database, a pharmacy handover could then be stamped about a second before its prescription. Tested in `security.int.test.ts`.

## A09 Security logging and alerting failures

- Every read and write of patient data is audited: who, what, which patient, when, from where, and the access basis. This includes National ID look-ups, prescription codes that match nothing, emergency-card scans and break-glass.
- Patients see who opened their record, and admins review every emergency access.
- Logs are structured (pino) and redact authorization headers, cookies, passwords, tokens and National IDs.
- **Open:** nothing raises an alert, for example on many failed sign-ins or a broken audit chain. A deployment would forward the logs to a monitoring service.

## A10 Mishandling of exceptional conditions

- In production, unexpected errors reach the client only as `Internal server error`, with no message, stack trace, SQL or path. The details go to the server log. See `errors.test.ts`.
- No operation crashes on placeholder input: the matrix test sends made-up ids and text to every operation as every role, and checks that none gives `INTERNAL_SERVER_ERROR`.
- The reminder scheduler skips a time missed by more than 30 minutes rather than sending it late.

## Open before any real use

- **Shared rate-limit store.** Limits are kept in memory per API server. With several servers, use a shared store (Redis).
- **Shared addresses.** A hospital where many staff share one public IP address could reach the per-address sign-in limit. Raise it or count per network there.
- **Proxy settings.** Behind a load balancer, set `TRUST_PROXY` to the number of proxies, or every client will appear as the proxy's address.
- **Frontend headers.** Serve the web app with its own CSP and security headers wherever it is hosted (the prototype isn't hosted).
- **Second sign-in factor.** Add one for clinicians and admins.
- **Alerting** (see A09).
- **Manual accessibility pass.** An NVDA and TalkBack screen-reader pass is still to do (see PROGRESS).
