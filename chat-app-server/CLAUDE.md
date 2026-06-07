# chat-app-server

NestJS 11 · TypeScript · Bun · Prisma 7 · PostgreSQL · Passport JWT + Google OAuth · multi-device sessions

## Current state (for a fresh session)

**Built & verified end-to-end:**
- **Auth**: register + email verification (Mailtrap), login (gated on verified + Google-only guard),
  refresh with rotation, logout (single device) + logout-all, Google OAuth with account linking.
- **Sessions**: multi-device refresh tokens in a dedicated `refresh_tokens` table (login on one
  device doesn't log out others).
- **Users**: `GET /users/me` only. Service has full CRUD methods but no update/delete routes yet.
- **Infra**: global JWT guard (`@Public()` opt-out), rate limiting, Joi env validation,
  graceful shutdown, PostgreSQL via Docker.

**Not built yet (roadmap, rough priority):**
1. Tests (Jest) — auth has zero coverage, highest-value gap
2. Password reset (same JWT-`purpose` pattern as email verification)
3. `PATCH /users/me` + `DELETE /users/me` (service methods exist, no routes)
4. Frontend (React/Vite at `localhost:5173`) — Google callback already redirects there
5. WebSocket chat gateway + Redis adapter (the actual chat feature)
6. Change password / change email (with re-verification)

## Commands

All commands run from **this directory** (`chat-app-server/`). Running from the repo root breaks Prisma and Bun scripts.

```bash
bun run start:dev          # watch mode (port 3000)
bun run build              # compile to dist/
bun run lint
bun run test               # Jest (no tests yet)

docker compose up -d       # local Postgres 17 on host port 5433 (5432 is taken)
                           # if "Cannot connect to Docker daemon": open -a Docker, wait ~20s

bunx prisma generate                    # regenerate TS client (ALWAYS after a schema change)
bunx prisma migrate deploy              # apply existing migrations non-interactively
```

> **`migrate dev` is interactive** and blocks in this (non-interactive) shell whenever a
> migration has a warning (e.g. adding a unique index). Generate migrations like this instead:
> ```bash
> TS=$(date +%Y%m%d%H%M%S); DIR="prisma/migrations/${TS}_<name>"; mkdir -p "$DIR"
> bunx prisma migrate diff --from-config-datasource --to-schema prisma/schema.prisma --script > "$DIR/migration.sql"
> bunx prisma migrate deploy && bunx prisma generate
> ```

## Database — Prisma 7 + PostgreSQL

- Prisma 7 uses **driver adapters** — no query-engine binary. Connection is built in
  `src/prisma/prisma.service.ts` with `@prisma/adapter-pg` + `pg.Pool`. Pool closes in `onModuleDestroy`.
- **Never put `url =` inside `schema.prisma`** — Prisma 7 rejects it. DB URL lives in
  `prisma.config.ts` (for CLI) and `DATABASE_URL` env var (for the app).
- After **any** schema change: migrate **then `bunx prisma generate`**. Skipping `generate` →
  `TS2339: Property 'x' does not exist` on the new fields at build time (a real footgun here).
- Generated client is in `generated/prisma/` (gitignored). Docker volume: `chat-app-pgdata`.
- Local creds: `postgresql://chat:chat@localhost:5433/chat_app`.

## Environment & config

- All env vars are validated at boot by **Joi** (`src/config/validation.schema.ts`).
  Adding a new var requires a Joi rule — missing or short secrets → app refuses to start.
- Config is namespaced via `registerAs` in `src/auth/config/*.config.ts` and injected with
  `@Inject(xConfig.KEY)`. Follow this pattern; don't read `process.env` in business logic.
- `.env` is gitignored — never commit it. Current vars:
  `DATABASE_URL`, `JWT_SECRET`, `JWT_EXPIRE_IN`, `JWT_REFRESH_SECRET`, `JWT_REFRESH_EXPIRE_IN`,
  `EMAIL_VERIFICATION_SECRET`, `EMAIL_VERIFICATION_EXPIRE_IN`,
  `SMTP_HOST/PORT/USER/PASS`, `MAIL_FROM`, `APP_URL`,
  `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `GOOGLE_CALLBACK_URL`,
  `CORS_ORIGIN`, `PORT`.

## Auth architecture

**Closed by default** — global `JwtAuthGuard` (APP_GUARD in `app.module.ts`) protects every route.
Open a route with `@Public()` (`src/auth/decorators/public.decorator.ts`).
Never add `@UseGuards(JwtAuthGuard)` per-route — it's redundant.

**Rate limiting** — global `ThrottlerGuard`; stricter per-route with `@Throttle({ short: { limit, ttl } })`.
Auth endpoints (login/register/google/verify/resend) all have explicit `@Throttle`.

**Tokens (three kinds, separate secrets):**
- Access JWT 15 min — Bearer header; payload `{ id }`.
- Refresh JWT 7 days — httpOnly cookie scoped to **`/auth`** (so logout receives it too);
  payload `{ id, jti }`. See sessions below.
- Email-verification JWT 24 h — stateless, `{ sub, purpose: 'verify-email' }`, own secret.
  `purpose` guards against cross-flow token reuse.

**Sessions / multi-device** (`src/auth/refresh-token.service.ts`, table `refresh_tokens`):
- `issueTokens` mints a `jti` (= the session row's PK), signs it into the refresh JWT, and stores
  the bcrypt-hashed refresh token in a new `refresh_tokens` row. One row = one device/session.
- `refreshTokens(userId, jti, rawToken)` looks up the row by `jti`, compares the hash, then
  **rotates**: deletes the old row and issues a fresh pair. A replayed old token misses the `jti`
  lookup → 401 (basic reuse protection).
- `POST /auth/logout` — ends the **current** session only (jti from the refresh cookie); other
  devices stay logged in. It's access-guarded, so the client sends Bearer access token **and** the
  refresh cookie.
- `POST /auth/logout-all` — deletes every `refresh_tokens` row for the user.
- Session `expiresAt` is derived from the refresh JWT's own `exp` claim.

**Email verification:**
- `register` does NOT issue tokens — creates user (`emailVerified=false`) and sends a link.
- `login` returns 403 `Email not verified` until the link is clicked.
- Email send is non-fatal (`trySendVerificationEmail`) — SMTP failure returns `emailSent: false`
  instead of 500; user recovers via `POST /auth/resend-verification`.

**Google OAuth:**
- `GET /auth/google` → 302 to Google consent (GoogleAuthGuard).
- `GET /auth/google/callback` → `validateGoogleUser` (find-or-create + link) → `oauthLogin`
  → sets refresh cookie → `res.redirect(CORS_ORIGIN)`.
- Find-or-create: (1) by `googleId` → login; (2) by email → link `googleId`+`emailVerified=true`;
  (3) new user → create without password, `emailVerified=true`.
- `validateUser` (password login) guards null `hashedPassword`: throws
  `'This account uses Google sign-in'` for Google-only accounts.

**`@CurrentUser()`** reads `request.user`; `JwtStrategy.validate` re-queries the DB to confirm the user still exists.

## API endpoints

`protected` = needs access token (global guard); `public` = `@Public()`.

| Method | Path | Access | Input | Returns |
|--------|------|--------|-------|---------|
| POST | `/auth/register` | public · 5/min | `{ email, password, name }` | `{ user, emailSent, message }` (no tokens) |
| GET | `/auth/verify-email` | public · 10/min | `?token=` | `{ success, message }` |
| POST | `/auth/resend-verification` | public · 3/min | `{ email }` | `{ message }` (generic, no enumeration) |
| POST | `/auth/login` | public · 5/min | `{ email, password }` | `{ accessToken }` + refresh cookie |
| POST | `/auth/refresh` | public + RefreshJwtGuard · 10/min | refresh cookie | `{ accessToken }` + rotated cookie |
| GET | `/auth/google` | public | — | 302 → Google consent |
| GET | `/auth/google/callback` | public | — | 302 → `CORS_ORIGIN` + refresh cookie |
| POST | `/auth/logout` | protected | refresh cookie | `{ success }` — ends this session |
| POST | `/auth/logout-all` | protected | — | `{ success }` — ends all sessions |
| GET | `/users/me` | protected | — | `{ id, email, name, createdAt, updatedAt }` |

## Schema highlights (`prisma/schema.prisma`)

```prisma
model User {
  email          String  @unique
  name           String                  // NOT unique — Google display names can clash
  hashedPassword String?                 // null for Google-only accounts
  googleId       String? @unique
  emailVerified  Boolean @default(false)
  refreshTokens  RefreshToken[]
  // ...messages, chats, timestamps
}

model RefreshToken {
  id          String   @id @default(uuid())  // also used as the JWT `jti`
  hashedToken String
  user        User     @relation(fields: [userId], references: [id], onDelete: Cascade)
  userId      String
  expiresAt   DateTime
  @@index([userId])
  @@map("refresh_tokens")
}
```
`Chat` and `Message` models exist in the schema but have no module/routes yet.

## Conventions

- Feature modules: `*.module.ts` / `*.controller.ts` / `*.service.ts` + `dto/` + `types/`.
  All DB access goes through services via `PrismaService`.
- Global `ValidationPipe` (whitelist + forbidNonWhitelisted + transform) — every body needs a DTO.
- Never return `hashedPassword` or refresh-token hashes to clients. Use explicit `select`
  (see `UsersService.getProfile`).
- Comments explain **why**, not what. Match existing density — don't over-comment.

## Git

- **Commit regularly, in small logical units** — one feature/fix per commit. Commit after each
  working increment that passes `bun run build` (and tests, once they exist), not in one giant
  batch at the end of a session.
- Conventional commit messages: `feat:` / `fix:` / `chore:` / `docs:` / `refactor:` / `test:`,
  optionally scoped (`feat(auth): ...`).
- Work on `dev`; keep `main` for stable releases. Never commit `.env`, `dev.db`, or
  `generated/` (all gitignored).

## Manual testing

- Port 3000 is usually the running `start:dev` — run smoke tests on a free port: `PORT=3100 node dist/src/main.js`.
- Live Google OAuth **requires port 3000** (registered callback URL).
- Email/verification: generate a verify token in tests with the same secret —
  `node -e "console.log(require('jsonwebtoken').sign({sub:'<id>',purpose:'verify-email'}, process.env.EMAIL_VERIFICATION_SECRET, {expiresIn:'24h'}))"`.
- Multi-device: use two cookie jars (`curl -c jarA` / `-c jarB`) to simulate two devices.
- Bash gotchas in this shell: it's **fish** (use `bash -c '...'` or a script for bash syntax);
  `UID`/`status` are read-only — name loop vars `USERID`/`hs`.
- Cleanup test users: `docker exec chat-app-postgres psql -U chat -d chat_app -c "DELETE FROM users WHERE email='...';"`
  (cascades to their `refresh_tokens`).
