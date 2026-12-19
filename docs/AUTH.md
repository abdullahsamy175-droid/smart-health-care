# Authentication and Sessions

How sign-in works in the API, for the frontend (Phase 3) and the report.

## Tokens

| | Access token | Refresh token |
|---|---|---|
| What | JWT (HS256), claims `sub`, `sid` (session id), `role` | Random 256-bit value; only its SHA-256 hash is stored |
| Lifetime | 15 minutes (`ACCESS_TOKEN_TTL_MINUTES`) | Session family lives at most 7 days (`SESSION_ABSOLUTE_TTL_DAYS`) |
| Where | Response body; keep it **in memory** and send `Authorization: Bearer <token>` | `shc_rt` cookie: `HttpOnly`, `SameSite=Strict`, `Path=/graphql`, `Secure` in production |

Every request with an access token re-checks its session in the database, so logout, suspension and
the idle timeout take effect immediately, and the role always comes from the database.

## Rules

- **Idle timeout:** a session with no requests for 30 minutes (`SESSION_IDLE_TIMEOUT_MINUTES`) is revoked on its next use.
- **Rotation:** `refreshSession` issues a new access token and a new refresh cookie; the old pair stops working.
- **Reuse detection:** presenting an already-rotated refresh token revokes the whole session family (every token descended from that login).
  The frontend must therefore send only **one refresh at a time**.
- **Lockout:** 5 wrong passwords lock the account for 15 minutes.
- **Verification codes:** 6 digits, valid 10 minutes, 5 attempts, one resend per 60 seconds; stored as a keyed hash.
- **Passwords:** bcrypt (cost 12); at least 10 characters with a letter and a number; at most 72 bytes.
- Unknown email and wrong password give the same error; `resendVerificationCode` always returns `true`.

## GraphQL operations

| Operation | Needs | Result |
|---|---|---|
| `registerPatient(input)` | — | Creates a `pending_verification` patient; emails a code. Birth date and gender come from the National ID. `consentToDataAggregation` must be `true`. |
| `verifyEmail(email, code)` | — | Activates the account and signs in (`AuthPayload` + cookie). |
| `resendVerificationCode(email)` | — | Sends a new code. |
| `login(email, password)` | — | `AuthPayload` + cookie. |
| `refreshSession` | cookie | New `AuthPayload` + rotated cookie. |
| `me` | access token | The signed-in user. |
| `logout` | access token or cookie | Ends this session, clears the cookie. |
| `logoutAllSessions` | access token | Ends every session of the user. |

Staff accounts (doctors, pharmacists, hospital staff) are created by an admin (Step 2.7); the first
admin comes from the seed (Step 2.8). Password reset is not built yet.

## Error codes (`extensions.code`)

| Code | Meaning | Frontend action |
|---|---|---|
| `UNAUTHENTICATED` | See `extensions.reason` | `TOKEN_EXPIRED` → call `refreshSession` once, retry. Anything else → go to sign-in. |
| `INVALID_CREDENTIALS` | Wrong email or password | Show message |
| `EMAIL_NOT_VERIFIED` | Correct password, not verified | Go to the code screen |
| `ACCOUNT_LOCKED` | Too many failures (`retryAfterSeconds`) | Show wait time |
| `ACCOUNT_DISABLED` | Suspended or deactivated | Show message |
| `INVALID_CODE` | `reason`: `INVALID`, `EXPIRED`, `TOO_MANY_ATTEMPTS` | Retry or resend |
| `RATE_LIMITED` | Resend too soon (`retryAfterSeconds`) | Disable button |
| `REGISTRATION_FAILED` | Email or National ID already registered (deliberately vague) | Suggest sign-in |
| `BAD_USER_INPUT` | Validation; `extensions.field` names the input | Highlight field |

`UNAUTHENTICATED` reasons: `MISSING_TOKEN`, `INVALID_TOKEN`, `TOKEN_EXPIRED`, `SESSION_REVOKED`,
`SESSION_IDLE_TIMEOUT`, `SESSION_EXPIRED`, `ACCOUNT_DISABLED`.

## Local development

The verification code is printed in the dev server log as `DEV ONLY: one-time code` (`devCode`).

## In the web app (frontend/src/auth/)

- The access token is kept in memory only (`session.ts`), never in localStorage or sessionStorage. On page load the app calls `refreshSession` with the cookie; `MISSING_TOKEN` simply means nobody is signed in.
- `lib/apollo.ts` adds the `Authorization` header, renews a token that has under 30 seconds left before sending, and on `TOKEN_EXPIRED`, `SESSION_REVOKED` or `INVALID_TOKEN` renews and retries the request once. Any other `UNAUTHENTICATED` reason signs out and the sign-in page says why.
- One refresh at a time, across tabs: a Web Lock (`shc-auth-refresh`) serialises refreshes, and the new session is posted to the other tabs on a BroadcastChannel (`shc-auth`), so a tab that waited for the lock uses it instead of refreshing again. Signing out is broadcast the same way.
- Idle: clicks, key presses, scrolling and touches count as activity (pointer movement does not), shared between tabs through localStorage (`shc:last-activity`, a timestamp only). A warning appears at 28 minutes and the app signs out at 30, matching the server. While someone is active, the app renews at least every 10 minutes so the server's idle clock stays in step.
- Signing out, or another person signing in, clears the Apollo cache, so nothing loaded for one person stays in memory for the next.
