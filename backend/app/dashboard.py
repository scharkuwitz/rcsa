"""Read-only views: the auditor's cycle dashboard and the reference (methodology) data."""

from fastapi import APIRouter, Depends

from . import db, rules
from .http import HttpError, User, auditor, current_user, parse_id
from .registers import load_ref

router = APIRouter(prefix="/api")


@router.get("/cycles/{cycle_id}/dashboard")
async def cycle_dashboard(cycle_id: str, _: User = Depends(auditor)):
    """Every register of the cycle with its scored items, for the auditor to aggregate and filter.

    Items of registers not sent yet are included (the auditor's live view); the client decides
    whether to count them.
    """
    cycle_id = parse_id(cycle_id)
    async with db.tx("repeatable_read") as con:
        c = await con.fetchrow("SELECT * FROM risk_cycles WHERE id = $1", cycle_id)
        if c is None:
            raise HttpError(404, "Cycle not found")
        regs = await con.fetch(
            """SELECT cc.id, cc.company_id, cc.status, cc.opened_at, cc.submitted_at,
                      co.name, co.short_name,
                      (SELECT max(i.updated_at) FROM risk_items i WHERE i.cycle_company_id = cc.id)
                        AS last_item_at
               FROM cycle_companies cc JOIN companies co ON co.id = cc.company_id
               WHERE cc.cycle_id = $1 ORDER BY co."order" """,
            cycle_id,
        )
        items = await con.fetch(
            """SELECT i.id, i.cycle_company_id, i.seq, i.dept, i.type_id, i.risk, i.likelihood,
                      i.impact, i.level, i.rank, i.grade, i.response_type_id, i.owner, i.is_top
               FROM risk_items i JOIN cycle_companies cc ON cc.id = i.cycle_company_id
               WHERE cc.cycle_id = $1 ORDER BY i.cycle_company_id, i.seq""",
            cycle_id,
        )
        ref = await load_ref(con, c["ref_version_id"])
    today = db.ulaanbaatar_today()
    due = db.day(c["due_date"])
    return {
        "today": today,
        "cycle": {
            "id": c["id"],
            "year": c["year"],
            "title": c["title"],
            "status": c["status"],
            "startDate": db.day(c["start_date"]),
            "dueDate": due,
            "topMin": c["top_min"],
        },
        "registers": [
            {
                "id": r["id"],
                "companyId": r["company_id"],
                "companyName": r["name"],
                "shortName": r["short_name"],
                "status": r["status"],
                "openedAt": db.iso(r["opened_at"]),
                "submittedAt": db.iso(r["submitted_at"]),
                "lastItemAt": db.iso(r["last_item_at"]),
                "overdue": rules.is_overdue(due, r["status"], today),
            }
            for r in regs
        ],
        "items": [
            {
                "id": r["id"],
                "registerId": r["cycle_company_id"],
                "seq": r["seq"],
                "dept": r["dept"],
                "typeId": r["type_id"],
                "risk": r["risk"],
                "likelihood": r["likelihood"],
                "impact": r["impact"],
                "level": r["level"],
                "rank": r["rank"],
                "grade": r["grade"],
                "responseTypeId": r["response_type_id"],
                "owner": r["owner"],
                "isTop": r["is_top"],
            }
            for r in items
        ],
        "ref": ref,
    }


@router.get("/reference")
async def reference(_: User = Depends(current_user)):
    """The current reference version: risk types, scales, matrix, grades and response types."""
    async with db.tx("repeatable_read") as con:
        v = await con.fetchrow("SELECT id, name FROM ref_versions WHERE is_current LIMIT 1")
        if v is None:
            raise HttpError(404, "No current reference version")
        ref = await load_ref(con, v["id"])
    return {"reference": {"version": v["name"], **ref}}
