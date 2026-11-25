# RCSA

Risk and Control Self-Assessment system (Next.js + Prisma + PostgreSQL).

## Run locally

```bash
cp .env.example .env        # set JWT_SECRET (see below) and SEED_PASSWORD (max 72 bytes)
docker compose up -d db     # PostgreSQL 16 on localhost:5432
npm install                 # also runs `prisma generate`
npm run db:migrate          # create the tables
npm run db:seed             # roles, lookups, reference data, 17 companies, 22 users
npm run dev                 # http://localhost:3000
```

Generate a signing key with `openssl rand -base64 48` (the app refuses the placeholder and anything
under 32 characters).

Sign in with a seeded user and the `SEED_PASSWORD` from `.env`:

- Auditors: `auditor1@max.test` … `auditor5@max.test`
- Risk managers: `rm.<company code>@max.test` (for example `rm.max_impex@max.test`)

Health check: `GET http://localhost:3000/api/health` → `{"ok":true,"db":true}`

## Commands

| Command                                           | What it does                                                                               |
| ------------------------------------------------- | ------------------------------------------------------------------------------------------ |
| `npm run dev`                                     | Start the dev server on port 3000                                                          |
| `npm run build`                                   | Production build                                                                           |
| `npm start`                                       | Serve the production build                                                                 |
| `npm run lint`                                    | ESLint                                                                                     |
| `npm run typecheck`                               | Generate Next route types, then `tsc --noEmit`                                             |
| `npm run format`                                  | Prettier, write changes (`format:check` only checks)                                       |
| `npm test`                                        | Vitest unit tests, no database needed                                                      |
| `npm run test:db`                                 | Vitest tests that need the dev database (seed, cycle service); they remove their own data  |
| `npm run e2e`                                     | Playwright tests; starts `npm run dev` itself, needs the seeded dev DB, removes its cycles |
| `npm run db:migrate`                              | Apply schema changes and create a new migration (`prisma migrate dev`)                     |
| `npm run db:seed`                                 | Run the idempotent seed; existing users keep their password hash                           |
| `npm run db:reset`                                | **Destructive:** drop the dev DB, re-apply all migrations and re-seed with `SEED_PASSWORD` |
| `npm run db:generate`                             | Regenerate the Prisma client into `src/generated/prisma`                                   |
| `docker compose up -d db` / `docker compose down` | Start / stop the local PostgreSQL (data stays in the `rcsa_pgdata` volume)                 |

`db:reset` wipes all data, so use it on the local dev database only. If you change `SEED_PASSWORD` after the
first seed, run `db:reset`: the seed only sets a password hash when it creates a user.

## Production settings

- `SEED_PASSWORD`: not the placeholder (the seed refuses it). The seed only sets a hash when it creates
  a user, so to rotate the password of an already seeded database, update `users.password_hash` with a
  bcrypt hash of the new password (or, in development only, run `db:reset`).
- `JWT_SECRET`: random, 32+ characters (`openssl rand -base64 48`).
- `PUBLIC_ORIGIN`: the exact public origin, for example `https://rcsa.example.com`. Login, logout
  and every write endpoint refuse browser requests from any other origin.
- `TRUST_PROXY=1`: only behind a reverse proxy that overwrites `X-Forwarded-For`, `-Host` and
  `-Proto`. It adds a per-client-IP login budget.
- Failed-login throttling is in memory and per process (10 attempts per email per 15 minutes).
  Run a single instance, or move the counters to a shared store first.

## Notes

- `appendix/` holds real company risk data and is git-ignored.
- Work happens on `add-feature-*` branches merged into `main` through pull requests.
- Test data: e2e cycles use year 2099 and titles starting with `E2E `; they are deleted after the
  run, so do not create real cycles with that pattern in a dev database you test against.
- Next.js 16 uses `src/proxy.ts` (the renamed middleware) for redirects; real authorization is in
  `src/server/auth.ts` and the route handlers.
