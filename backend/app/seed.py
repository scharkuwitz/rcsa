"""Idempotent seed: roles, lookups, reference data v1 (methodology, glossary, scales, matrix, ...), 17 companies, dummy users.

Run: `uv run python -m app.seed`. Every row is upserted by its natural key; password hashes are set
only when a user is created. Logins: auditor1..5@max.test and rm.<company code>@max.test.
"""

import asyncio
import json
import os
from pathlib import Path

import bcrypt

from . import db

DATA = json.loads((Path(__file__).parent / "data" / "seed.json").read_text(encoding="utf-8"))
AUDITOR_COUNT = 5


def _password() -> bytes:
    pw = os.environ.get("SEED_PASSWORD", "")
    if not pw or pw.startswith("change-me"):
        raise SystemExit("Set SEED_PASSWORD (not the .env.example placeholder)")
    if len(pw.encode()) > 72:
        raise SystemExit("SEED_PASSWORD must be at most 72 bytes")
    return pw.encode()


async def seed() -> None:
    password_hash = bcrypt.hashpw(_password(), bcrypt.gensalt(10)).decode()
    d = DATA
    async with db.tx() as con:

        async def upsert(table: str, keys: dict, values: dict) -> str:
            where = " AND ".join(f'"{k}" = ${i + 1}' for i, k in enumerate(keys))
            found = await con.fetchval(f"SELECT id FROM {table} WHERE {where}", *keys.values())
            if found:
                if values:
                    sets = ", ".join(f'"{k}" = ${i + 2}' for i, k in enumerate(values))
                    await con.execute(f"UPDATE {table} SET {sets} WHERE id = $1", found, *values.values())
                return found
            row = {"id": db.new_id(), **keys, **values}
            cols = ", ".join(f'"{k}"' for k in row)
            params = ", ".join(f"${i + 1}" for i in range(len(row)))
            await con.execute(f"INSERT INTO {table} ({cols}) VALUES ({params})", *row.values())
            return row["id"]

        roles = {
            r["code"]: await upsert("roles", {"code": r["code"]}, {"label": r["label"]}) for r in d["roles"]
        }
        for lk in d["lookups"]:
            await upsert(
                "lookups",
                {"kind": lk["kind"], "code": lk["code"]},
                {k: lk[k] for k in ("label", "description", "icon", "color", "order")},
            )

        # The seed version becomes current only while no version is: an edited one stays current.
        has_current = await con.fetchval("SELECT EXISTS (SELECT 1 FROM ref_versions WHERE is_current)")
        ref = await upsert(
            "ref_versions",
            {"name": d["refVersion"]},
            {"methodology": d["methodology"], "terms": d["terms"]}
            | ({} if has_current else {"is_current": True}),
        )
        for t in d["riskTypes"]:
            await upsert(
                "ref_risk_types",
                {"ref_version_id": ref, "code": t["code"]},
                {"label": t["label"], "description": t["description"], "order": t["order"]},
            )
        for kind, scale in (("probability", d["probabilityScale"]), ("impact", d["impactScale"])):
            for s in scale:
                await upsert(
                    "ref_scales",
                    {"ref_version_id": ref, "kind": kind, "score": s["score"]},
                    {"label": s["label"], "description": s["description"], "frequency": s.get("frequency")},
                )
        for c in d["matrixCells"]:
            await upsert(
                "ref_matrix_cells",
                {"ref_version_id": ref, "likelihood": c["likelihood"], "impact": c["impact"]},
                {"rank": c["rank"], "grade_code": c["gradeCode"]},
            )
        for g in d["grades"]:
            await upsert(
                "ref_grades",
                {"ref_version_id": ref, "code": g["code"]},
                {"label": g["label"], "description": g["description"], "color": g["color"]},
            )
        for r in d["responseTypes"]:
            await upsert(
                "ref_response_types",
                {"ref_version_id": ref, "code": r["code"]},
                {
                    "label": r["label"],
                    "label_en": r["labelEn"],
                    "description": r["description"],
                    "order": r["order"],
                },
            )

        companies = {}
        for i, c in enumerate(d["companies"]):
            companies[c["code"]] = await upsert(
                "companies",
                {"code": c["code"]},
                {"name": c["name"], "short_name": c["shortName"], "order": i + 1},
            )

        async def user(email: str, full_name: str, role: str, company_id: str | None) -> None:
            exists = await con.fetchval("SELECT id FROM users WHERE email = $1", email)
            values = {"full_name": full_name, "role_id": roles[role], "company_id": company_id}
            if not exists:
                values["password_hash"] = password_hash
            await upsert("users", {"email": email}, values)

        for n in range(1, AUDITOR_COUNT + 1):
            await user(f"auditor{n}@max.test", f"Аудитор {n}", "group_auditor", None)
        for c in d["companies"]:
            await user(
                f"rm.{c['code']}@max.test",
                f"Эрсдэлийн менежер, {c['shortName']}",
                "risk_manager",
                companies[c["code"]],
            )


async def main() -> None:
    await seed()
    print("Seed complete.")
    await db.close_pool()


if __name__ == "__main__":
    asyncio.run(main())
