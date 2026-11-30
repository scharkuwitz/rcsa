"""Applies backend/migrations/*.sql in name order, once each. Run: `uv run python -m app.migrate`.

A database first created by Prisma is adopted: the migrations Prisma already applied are recorded
as done instead of being run again.
"""

import asyncio
from pathlib import Path

from . import db

MIGRATIONS = Path(__file__).resolve().parents[1] / "migrations"
# Prisma's folder names for the migrations that 001 and 002 copy.
PRISMA_NAMES = {
    "20261125002045_init": "001_init.sql",
    "20261127000000_drop_cycle_company_auditor": "002_drop_cycle_company_auditor.sql",
}


async def migrate() -> list[str]:
    applied_now = []
    async with db.tx() as con:
        await con.execute("SELECT pg_advisory_xact_lock(7212001)")
        await con.execute(
            "CREATE TABLE IF NOT EXISTS schema_migrations (name text PRIMARY KEY, at timestamptz DEFAULT now())"
        )
        if await con.fetchval("SELECT to_regclass('_prisma_migrations') IS NOT NULL"):
            for row in await con.fetch(
                "SELECT migration_name FROM _prisma_migrations WHERE finished_at IS NOT NULL"
            ):
                name = PRISMA_NAMES.get(row["migration_name"])
                if name:
                    await con.execute(
                        "INSERT INTO schema_migrations (name) VALUES ($1) ON CONFLICT DO NOTHING", name
                    )
        done = {r["name"] for r in await con.fetch("SELECT name FROM schema_migrations")}
        for path in sorted(MIGRATIONS.glob("*.sql")):
            if path.name in done:
                continue
            await con.execute(path.read_text(encoding="utf-8"))
            await con.execute("INSERT INTO schema_migrations (name) VALUES ($1)", path.name)
            applied_now.append(path.name)
    return applied_now


async def main() -> None:
    applied = await migrate()
    print("Applied: " + (", ".join(applied) if applied else "nothing (up to date)"))
    await db.close_pool()


if __name__ == "__main__":
    asyncio.run(main())
