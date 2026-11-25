# RCSA

Risk and Control Self-Assessment system (Next.js + Prisma + PostgreSQL).

## Run locally

```bash
cp .env.example .env
docker compose up -d db
npm install
npm run dev
```

Health check: `GET http://localhost:3000/api/health` → `{"ok":true,"db":true}`

## Scripts

`dev`, `build`, `lint`, `typecheck`, `test` (Vitest), `e2e` (Playwright), `format`, `db:migrate`, `db:seed`, `db:reset`.

## Notes

- `appendix/` holds real company risk data and is git-ignored.
- Work happens on `milestone/mN-<slug>` branches merged into `main` through pull requests.
