# NestJS Authentication API

[![CI](https://github.com/Julio-Telles/NestJS-authentication/actions/workflows/ci.yml/badge.svg)](https://github.com/Julio-Telles/NestJS-authentication/actions/workflows/ci.yml)

Email and password authentication for an API, built with NestJS 11, TypeORM and PostgreSQL: sign up, login, rotating refresh tokens, change password, forgot and reset password, and guards that protect every route by default.

Interactive docs (Swagger) run at `/docs`.

## Endpoints

| Method | Path | Access | What it does |
|---|---|---|---|
| POST | `/auth/sign-up` | public, rate-limited | Creates an account and returns a token pair |
| POST | `/auth/login` | public, rate-limited | Returns a token pair |
| POST | `/auth/refresh` | public | Exchanges a refresh token for a new pair (each refresh token works once) |
| POST | `/auth/logout` | public | Ends the session the refresh token belongs to |
| POST | `/auth/change-password` | signed in | Changes the password and ends every session |
| POST | `/auth/forgot-password` | public, rate-limited | Emails a reset link; answers the same for unknown emails |
| POST | `/auth/reset-password` | public, rate-limited | Sets a new password from the emailed token and ends every session |
| GET | `/users/me` | signed in | The caller's profile |
| GET | `/users` | admins | Every user |
| GET | `/health` | public | `{ "status": "ok" }` when the database answers |

Signed-in routes take the access token as `Authorization: Bearer <accessToken>`.

## Security decisions

- **Closed by default.** A global guard requires a valid access token on every route; public routes opt out with `@Public()`. A second global guard checks `@Roles(...)`.
- **Passwords** are hashed with **scrypt** (N = 2¹⁵, r = 8, memory-hard, built into Node). Hashes carry their parameters, so the cost can be raised later. New passwords need 10+ characters with upper- and lowercase letters, a number and a symbol.
- **Short-lived access tokens** (JWT, HS256 only, 15 minutes) and **opaque refresh tokens** (7 days) stored only as SHA-256 hashes.
- **Refresh-token rotation with reuse detection.** Each refresh token works once. Presenting a spent one means it was copied, so the whole session (token family) is revoked. A conditional update makes two simultaneous refreshes with one token count as reuse.
- **No account enumeration.** Login answers the same for an unknown email and a wrong password, and spends the same scrypt time on both. Forgot-password always answers `202` and sends the email in the background.
- **Reset links** are single-use, expire in 30 minutes, are stored hashed, and a new request invalidates the previous link. A reset or a password change ends every session.
- **Rate limiting** on sign-up, login, forgot and reset password (10 requests per minute per client, configurable).
- **Input validation** rejects unknown fields, so a client can't send `"role": "admin"`. Emails are trimmed and lowercased. Helmet sets the security headers.
- **Configuration is validated at startup**: a missing or weak `JWT_SECRET` stops the app with a clear message.

## Run it with Docker Compose

Starts the API, PostgreSQL 18 and [Mailpit](https://mailpit.axllent.org/), which catches the reset emails:

```bash
docker compose up --build
```

- API and docs: http://localhost:3000/docs
- Emails: http://localhost:8025

Try the whole flow with curl:

```bash
# Sign up (returns accessToken and refreshToken)
curl -s localhost:3000/auth/sign-up -H 'Content-Type: application/json' \
  -d '{"name":"Ana Souza","email":"ana@example.com","password":"Correct-Horse-9"}'

# Call a protected route
curl -s localhost:3000/users/me -H "Authorization: Bearer <accessToken>"

# Ask for a reset link, open it in Mailpit, then set a new password with its token
curl -s localhost:3000/auth/forgot-password -H 'Content-Type: application/json' \
  -d '{"email":"ana@example.com"}'
curl -s localhost:3000/auth/reset-password -H 'Content-Type: application/json' \
  -d '{"token":"<token from the email>","newPassword":"Battery-Staple-42"}'
```

To make a user an admin:

```bash
docker compose exec db psql -U auth -d auth -c "UPDATE users SET role = 'admin' WHERE email = 'ana@example.com'"
```

The new role is in the next access token (log in again or refresh).

## Run it locally

Needs Node.js 20 or newer. No database server is required: `npm run db:local` starts an in-process Postgres ([PGlite](https://pglite.dev/)) on port 5432.

```bash
npm ci
cp .env.example .env      # then set JWT_SECRET (openssl rand -base64 48)
npm run db:local          # in one terminal
npm run start:dev         # in another; migrations run on startup
```

Without `SMTP_HOST`, reset links are written to the log instead of emailed.

## Tests

```bash
npm test            # unit tests
npm run test:e2e    # the real app over HTTP, against an in-memory Postgres
npm run lint
```

The end-to-end tests cover sign up, login, guards and roles, refresh rotation and reuse detection, logout, change password, the whole forgot and reset flow (expired, reused and replaced links) and rate limiting. GitHub Actions runs lint, build, both test suites, a dependency audit and the Docker build on every push.

## Configuration

| Variable | Default | Meaning |
|---|---|---|
| `DATABASE_URL` | required | `postgres://user:password@host:5432/database` |
| `JWT_SECRET` | required | At least 32 random characters |
| `PORT` | `3000` | HTTP port |
| `RUN_MIGRATIONS` | `true` | Apply pending migrations on startup |
| `ACCESS_TOKEN_TTL_SECONDS` | `900` | Access token lifetime |
| `REFRESH_TOKEN_TTL_DAYS` | `7` | Refresh token lifetime |
| `PASSWORD_RESET_TTL_MINUTES` | `30` | Reset link lifetime |
| `AUTH_THROTTLE_LIMIT` | `10` | Requests per minute per client on the sign-in routes |
| `APP_URL` | `http://localhost:3000` | Front end that receives `/reset-password?token=…` |
| `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` | unset, `587` | Mail server; without a host, links go to the log |
| `MAIL_FROM` | `NestJS Auth <no-reply@example.com>` | Sender of the emails |

## Project structure

```
src/
├── auth/        controller, service, password hashing (scrypt), tokens (JWT + rotating refresh),
│                guards (JWT, roles), decorators (@Public, @Roles, @CurrentUser), DTOs, entities
├── users/       user entity, roles, /users routes
├── mail/        MailService with SMTP and log implementations
├── database/    connection options, TypeORM CLI data source, migrations
├── config/      environment validation
└── app.setup.ts validation pipe, Helmet, Swagger (shared by main.ts and the e2e tests)
test/            end-to-end tests and the PGlite test app
```

## Trade-offs and next steps

- An access token stays valid until it expires (15 minutes), even after logout or a password change: it is checked by signature, not looked up. Shorter lifetimes or a revocation list close that window.
- Tokens are returned in the response body, which suits mobile apps and other APIs. A browser front end would keep the refresh token in an `HttpOnly` cookie instead.
- Possible additions: email verification on sign-up, social login (OAuth / OpenID Connect) and multi-factor authentication.

## License

[MIT](LICENSE)
