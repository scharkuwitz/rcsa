# RCSA

Risk and Control Self-Assessment system: a FastAPI backend, a Next.js frontend and PostgreSQL,
with Caddy in front of both.

```
browser → Caddy :8080 ─ /api/* → backend/  (FastAPI + asyncpg, uvicorn :8000) → PostgreSQL :5432
                      └ /*     → frontend/ (Next.js, :3000)
```

The browser only ever talks to Caddy, so the API is same-origin (`fetch("/api/...")`, cookie auth,
no CORS). Only the backend touches the database.

## Run

Needs only Docker (with Compose 2.22+). Every service, test and tool runs in a container.

```bash
cp .env.example .env                    # set JWT_SECRET and SEED_PASSWORD (max 72 bytes)
docker compose up -d --build            # db, backend, frontend, caddy
```

Open http://localhost:8080. On start the backend applies new migrations and runs the idempotent
seed. Generate a signing key with `openssl rand -base64 48` (the backend refuses the placeholder
and anything under 32 characters).

Sign in with a seeded user and the `SEED_PASSWORD` from `.env`:

- Auditors: `auditor1@max.test` … `auditor5@max.test`
- Risk managers: `rm.<company code>@max.test` (for example `rm.max_impex@max.test`)

Health check: `GET http://localhost:8080/api/health` → `{"ok":true,"db":true}`. API docs:
http://localhost:8080/api/docs. Only Caddy publishes a port; the database is reached with
`docker compose exec db psql -U rcsa`.

## Commands

| Command                                                         | What it does                                                                    |
| --------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| `docker compose up -d --build` / `docker compose down`          | Build and start / stop the stack (data stays in the `rcsa_pgdata` volume)       |
| `docker compose watch`                                          | Development: backend code syncs and restarts; frontend and lockfile edits rebuild |
| `docker compose logs -f backend`                                | Follow a service's logs                                                          |
| `docker compose run --rm backend-test`                          | pytest: rule unit tests + API tests against the dev DB (they delete their 2099 data) |
| `docker compose run --rm backend-test ruff check .`             | Lint (also `ruff format --check .`)                                              |
| `docker compose run --rm frontend-test`                         | Playwright e2e through Caddy; failures land in `frontend/test-results/`          |
| `docker compose run --rm frontend-test npm run lint`            | ESLint (also `npm run typecheck`, `npm run format:check`)                        |

The `*-test` services (profile `test`) are rebuilt from the working tree with `--build`. Schema
changes: add the next numbered `backend/migrations/NNN_name.sql`; the backend applies it on
restart. To start over in development only: `docker compose down -v`, then `up` again.

## Environment

`docker-compose.yml` reads the repo-root `.env`; it sets the database and service URLs itself.

| Variable        | Used by       | Meaning                                                                   |
| --------------- | ------------- | ------------------------------------------------------------------------- |
| `JWT_SECRET`    | backend, e2e  | Session signing key, random, 32+ characters                               |
| `SEED_PASSWORD` | seed, tests   | Password of every seeded user (set only when a user is created)           |
| `HTTP_PORT`     | caddy         | Host port of the app (default `8080`)                                     |
| `PUBLIC_ORIGIN` | backend       | Production: the exact public origin; writes from any other Origin get 403 |
| `COOKIE_SECURE` | backend       | Production over HTTPS: `1` marks the session cookie Secure                |

Failed-login throttling is in memory and per process (10 attempts per email per 15 minutes): run
one backend instance.

## Notes

- `appendix/` holds real company risk data and is git-ignored.
- Work happens on `add-feature-*` / `fix-*` branches merged into `main` through pull requests.
- Tests create cycles in year 2099 and delete them afterwards.
- Next.js 16 uses `frontend/src/proxy.ts` (the renamed middleware) only to send visitors without a
  session cookie to `/login`; the backend authorizes every request.

## Contributors

- [scharkuwitz](https://github.com/scharkuwitz)
- [Claude](https://claude.com/claude-code) (Anthropic), through Claude Code

## License

[GNU General Public License v3.0](LICENSE).
