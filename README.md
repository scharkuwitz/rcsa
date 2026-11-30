# RCSA

Risk and Control Self-Assessment system: a FastAPI backend, a Next.js frontend and PostgreSQL,
with Caddy in front of both.

```
browser → Caddy :8080 ─ /api/* → backend/  (FastAPI + asyncpg, uvicorn :8000) → PostgreSQL :5432
                      └ /*     → frontend/ (Next.js, :3000)
```

The browser only ever talks to Caddy, so the API is same-origin (`fetch("/api/...")`, cookie auth,
no CORS). Only the backend touches the database.

## Run locally

Needs Docker, [uv](https://docs.astral.sh/uv/) and Node 24.

```bash
cp .env.example .env                    # set JWT_SECRET and SEED_PASSWORD (max 72 bytes)
docker compose up -d                    # PostgreSQL on :5432 and Caddy on :8080

cd backend
uv sync
uv run python -m app.migrate            # apply migrations/*.sql
uv run python -m app.seed               # roles, lookups, reference data, 17 companies, 22 users
uv run uvicorn app.main:app --reload --port 8000

cd frontend                             # in a second terminal
npm install
npm run dev                             # :3000
```

Open http://localhost:8080. Generate a signing key with `openssl rand -base64 48` (the backend
refuses the placeholder and anything under 32 characters).

Sign in with a seeded user and the `SEED_PASSWORD` from `.env`:

- Auditors: `auditor1@max.test` … `auditor5@max.test`
- Risk managers: `rm.<company code>@max.test` (for example `rm.max_impex@max.test`)

Health check: `GET http://localhost:8080/api/health` → `{"ok":true,"db":true}`. API docs:
http://localhost:8080/api/docs.

## Commands

| Where       | Command                                        | What it does                                                                       |
| ----------- | ---------------------------------------------- | ---------------------------------------------------------------------------------- |
| root        | `docker compose up -d` / `docker compose down` | Start / stop PostgreSQL and Caddy (data stays in the `rcsa_pgdata` volume)         |
| `backend/`  | `uv run uvicorn app.main:app --reload --port 8000` | API dev server                                                                 |
| `backend/`  | `uv run python -m app.migrate`                 | Apply new `migrations/*.sql` (each runs once; tracked in `schema_migrations`)      |
| `backend/`  | `uv run python -m app.seed`                    | Idempotent seed; existing users keep their password hash                           |
| `backend/`  | `uv run pytest`                                | Rule unit tests + API tests against the seeded dev DB (they delete their 2099 data) |
| `backend/`  | `uv run ruff check .` / `uv run ruff format .` | Lint / format                                                                      |
| `frontend/` | `npm run dev`                                  | Next.js dev server on :3000                                                        |
| `frontend/` | `npm run build` / `npm start`                  | Production build (standalone) / serve it                                           |
| `frontend/` | `npm run lint` · `npm run typecheck`           | ESLint · route types + `tsc --noEmit`                                              |
| `frontend/` | `npm run format` / `npm run format:check`      | Prettier                                                                           |
| `frontend/` | `npm run e2e`                                  | Playwright through Caddy (:8080); starts or reuses uvicorn and `next dev`          |

Schema changes: add the next numbered `backend/migrations/NNN_name.sql` and run `app.migrate`.
To start over in development only: `docker compose down -v`, then migrate and seed again.

## Environment

Both apps read the repo-root `.env` in development.

| Variable           | Used by  | Meaning                                                                       |
| ------------------ | -------- | ----------------------------------------------------------------------------- |
| `DATABASE_URL`     | backend, e2e cleanup | PostgreSQL connection string                                      |
| `JWT_SECRET`       | backend  | Session signing key, random, 32+ characters                                   |
| `SEED_PASSWORD`    | seed, tests | Password of every seeded user (set only when a user is created)            |
| `API_INTERNAL_URL` | frontend | Where server components reach the backend directly (default `http://localhost:8000`) |
| `PUBLIC_ORIGIN`    | backend  | Production: the exact public origin; writes from any other Origin get 403     |
| `COOKIE_SECURE`    | backend  | Production over HTTPS: `1` marks the session cookie Secure                    |

Failed-login throttling is in memory and per process (10 attempts per email per 15 minutes): run
one backend instance.

## Notes

- `appendix/` holds real company risk data and is git-ignored.
- Work happens on `add-feature-*` / `fix-*` branches merged into `main` through pull requests.
- Tests create cycles in year 2099 and delete them afterwards.
- Next.js 16 uses `frontend/src/proxy.ts` (the renamed middleware) only to send visitors without a
  session cookie to `/login`; the backend authorizes every request.
