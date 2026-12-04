# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

@frontend/AGENTS.md

RCSA (Risk and Control Self-Assessment): group auditors create yearly risk cycles and send them to
companies, whose risk managers fill in a risk register that is then submitted. The UI is Mongolian.

## Layout

```
Caddy :8080 ─ /api/* → backend/  FastAPI + asyncpg (uvicorn :8000) → PostgreSQL 16
            └ /*     → frontend/ Next.js 16 App Router + React 19 + Tailwind 4 (:3000)
```

Same origin for the browser: cookie auth, no CORS. Only the backend talks to the database.
Everything runs in Docker Compose (`backend/Dockerfile`, `frontend/Dockerfile`, each with a `runtime`
and a `test` stage); nothing is installed or run on the host. Commands and env vars are in
`README.md`; keep that table current when adding either.

## Backend (`backend/app`)

- `main.py` app + `/api/health`, `/api/lookups`; `auth.py` login/logout/me + failed-login throttle;
  `cycles.py` cycle setup; `registers.py` registers, items, submit; `dashboard.py` the auditor's
  `/api/cycles/{id}/dashboard`; `reference.py` the methodology page (`GET /api/reference` for
  everyone, `PUT` for auditors).
- `rules.py` holds the pure rules (cycle status guards, column validation, register status machine,
  submit validation, scoring); `tests/test_rules.py` covers them. Routes apply them inside a
  transaction.
- `http.py`: `HttpError(status, english, mongolian?, details?)` becomes `{error, message, details?}`;
  every response is `Cache-Control: private, no-store`. Role dependencies (`auditor`, `manager_json`,
  ...) check the role first, then the CSRF guard (JSON body + same Origin) for writes.
- `db.py`: one asyncpg pool. **A connection runs one query at a time**: await queries in order,
  never `asyncio.gather` on one connection. Mutations: `async with db.tx()`, lock the row first
  (`lock_cycle` FOR UPDATE; `lock_register` = cycle FOR SHARE then register FOR UPDATE), write an
  `audit_logs` row per change. Ids are cuid-shaped strings from `db.new_id()`; timestamps are naive
  UTC (TIMESTAMP(3)).
- Migrations: plain SQL in `backend/migrations`, applied by `app/migrate.py`. Seed data:
  `app/data/seed.json`; default column template: `app/data/default_columns.json`.
- The container migrates and seeds on start. Tests: `docker compose run --rm backend-test` (pytest;
  `ruff check .` too). They create cycles in year 2099 and delete them.

## Frontend (`frontend/src`)

- Server Components read through `lib/api.ts` (`apiGet`, `requirePageUser`, `getLookups`): it calls
  `API_INTERNAL_URL` directly with the request's cookie; 401 → `/login?expired=1`, 403/404 → not
  found. Client components call relative `/api/...` via `lib/api-client.ts`.
- Design system (from the HTML sketch in `appendix/`): tokens in `app/globals.css` `@theme`
  (`bg-card`, `text-ink-3`, `border-line`, `bg-pri`, grade marks) plus component classes (`.btn`,
  `.card`, `.kpi`, `.tbl`, `.badge`, `.in`, `.note`, `.hm`, `.seg`, `.ref-t`, `.colgrp`, `.tag`, `.fg`/`.fld`, `.pi`, `.nl`, `.chk`). Use them, not raw Tailwind
  palettes. The accent is the logo's indigo (`pri`) with a little gold. `components/app-shell.tsx` is
  the white sidebar with `app/logo_blue.png` + top bar; the menu per role is in `components/nav.tsx`.
- Auth will move to the host application: this app is to be embedded in a main Next app that owns
  the session and passes a JWT (role, company) — the login page is temporary.
- `lib/types.ts` mirrors the API's JSON shapes; `lib/register.ts` mirrors the completeness rule for
  display only. `proxy.ts` only redirects visitors without a session cookie.
- JS-only buttons stay disabled until hydrated (`useHydrated`), or e2e clicks get lost.
- e2e: `docker compose run --rm frontend-test` runs Playwright against `http://caddy:8080`
  (`npm run lint` / `typecheck` in the same service). The app runs as a production build.

## Domain rules

- Roles: `group_auditor` sees every cycle and company, never writes items; `risk_manager` sees only
  their own company's registers and never draft cycles.
- Cycle `draft → open → closed`. «Шинэ хуваарь» creates a draft at once (next year, Sep 1–Oct 31)
  and opens the one-page setup (info, companies, columns; no tabs). The cards have no save of their own:
  one «Хадгалах» beside Нийтлэх sends every card with unsaved changes (each to its own endpoint, in
  order, stopping at the first error), and Нийтлэх waits until none is left. Columns follow the sketch's
  template: Заавал (locked: always shown), Автомат (computed), Сонголттой (shown or hidden); the
  auditor only shows/hides them and adds text columns — "required" comes from the template. Publish
  freezes columns, reference version and company set; after that only due date and note change.
  Close makes every register read-only.
- Reference: an auditor's save never edits a version in place; it writes a new current version
  (`v2`, `v3`, ...), draft cycles move to it, published cycles keep theirs. A risk type with risks
  recorded under its code cannot be deleted. The seed makes `v1` current only when none is.
- Register `draft → open` (publish) `→ in_progress` (first item, same transaction) `→ sent` (submit:
  ≥1 item, required columns filled, TOP count ≥ top_min while the TOP column is shown; every failure
  is returned). Grades above L also need «шаардлагатай эсэх» = Тийм, measures, owner and due date,
  and may not be accepted (methodology 2.4.1; `rules.plan_errors`). Sent is read-only.
- The risk drawer mirrors the sketch's form: 1–5 pickers (stacked, one under the other) for
  likelihood/impact with live level and grade, numbered lists for current controls and planned measures (stored as `1. …
2. …`).
- No autosave: edits stay a draft in the drawer until «Хадгалах» (or «+ Шинэ эрсдэл», which saves and
  opens a blank risk) PATCHes the changed fields with the `updatedAt` last seen; a newer row is 409.
  Leaving with a draft asks first; the table's TOP star saves at once. The server
  computes level = L×I and rank/grade from the matrix (non-linear lookup).
- Language: codes and identifiers English; user-visible text Mongolian (`frontend/src/lib/i18n/mn.ts`,
  `backend/app/mn.py`, labels in DB lookup/ref tables). Tables and columns snake_case; JSON camelCase.

## Conventions

- `appendix/` holds real company data and is git-ignored: never commit or publish it.
- Branches are `add-feature-<slug>` or `fix-<slug>`, merged into `main` through PRs on `origin`.
  Never put milestone numbers (M1…) in branch names, commits or PRs.
