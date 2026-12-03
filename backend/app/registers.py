"""Company registers: list, read, items (create / autosave / delete) and submit."""

from datetime import date
from typing import Annotated, Literal

import asyncpg
from fastapi import APIRouter, Depends, Response
from pydantic import AfterValidator, Field

from . import db, mn, rules
from .cycles import DateStr, Id, Strict, _multi_line, _one_line, audit, load_columns, revision_of
from .http import HttpError, User, current_user, manager_json, manager_write, parse_id

router = APIRouter(prefix="/api")

Short = Annotated[str, Field(max_length=200), AfterValidator(_one_line)]
Long = Annotated[str, Field(max_length=4000), AfterValidator(_multi_line)]
Score = Annotated[int, Field(ge=1, le=5, strict=True)] | None
CustomValue = Long | bool | int | float | None
YesNo = Literal["yes", "no"] | None


class ItemPatch(Strict):
    updatedAt: Annotated[str, Field(max_length=40)]  # noqa: N815
    dept: Short | None = None
    typeId: Id | None = None  # noqa: N815
    risk: Long | None = None
    cause: Long | None = None
    description: Long | None = None
    currentControl: Long | None = None  # noqa: N815
    likelihood: Score = None
    impact: Score = None
    responseTypeId: Id | None = None  # noqa: N815
    action: Long | None = None
    owner: Short | None = None
    dueDate: DateStr | None = None  # noqa: N815
    isTop: bool | None = None  # noqa: N815
    scope: Literal["strategic", "tactical", "operational"] | None = None
    consequence: Long | None = None
    needAction: YesNo = None  # noqa: N815
    startDate: DateStr | None = None  # noqa: N815
    ogsm: YesNo = None
    monitorDate: DateStr | None = None  # noqa: N815
    targetGrade: Literal["L", "M", "H", "C"] | None = None  # noqa: N815
    customValues: (
        Annotated[dict[Annotated[str, Field(max_length=60)], CustomValue], Field(max_length=60)] | None
    ) = (  # noqa: N815
        None
    )


class Empty(Strict):
    pass


# Item field → column. Text fields are NOT NULL in the DB: a null there is refused.
COLUMNS = {
    "dept": "dept",
    "typeId": "type_id",
    "risk": "risk",
    "cause": "cause",
    "description": "description",
    "currentControl": "current_control",
    "likelihood": "likelihood",
    "impact": "impact",
    "responseTypeId": "response_type_id",
    "action": "action",
    "owner": "owner",
    "dueDate": "due_date",
    "isTop": "is_top",
    "scope": "scope",
    "consequence": "consequence",
    "needAction": "need_action",
    "startDate": "start_date",
    "ogsm": "ogsm",
    "monitorDate": "monitor_date",
    "targetGrade": "target_grade",
}
NULLABLE = {
    "typeId",
    "likelihood",
    "impact",
    "responseTypeId",
    "dueDate",
    "scope",
    "needAction",
    "startDate",
    "ogsm",
    "monitorDate",
    "targetGrade",
}
DATES = ("due_date", "start_date", "monitor_date")


def to_item(r) -> dict:
    custom = r["custom_values"]
    return {
        "id": r["id"],
        "seq": r["seq"],
        "dept": r["dept"],
        "typeId": r["type_id"],
        "risk": r["risk"],
        "cause": r["cause"],
        "description": r["description"],
        "currentControl": r["current_control"],
        "likelihood": r["likelihood"],
        "impact": r["impact"],
        "level": r["level"],
        "rank": r["rank"],
        "grade": r["grade"],
        "responseTypeId": r["response_type_id"],
        "action": r["action"],
        "owner": r["owner"],
        "dueDate": db.day(r["due_date"]),
        "isTop": r["is_top"],
        "scope": r["scope"],
        "consequence": r["consequence"],
        "needAction": r["need_action"],
        "startDate": db.day(r["start_date"]),
        "ogsm": r["ogsm"],
        "monitorDate": db.day(r["monitor_date"]),
        "targetGrade": r["target_grade"],
        "customValues": custom if isinstance(custom, dict) else {},
        "updatedAt": db.iso(r["updated_at"]),
    }


async def lock_register(con: asyncpg.Connection, cc_id: str) -> dict:
    """Cycle row FOR SHARE, then the register row FOR UPDATE (same order as publish: no deadlock)."""
    cycle_id = await con.fetchval("SELECT cycle_id FROM cycle_companies WHERE id = $1", cc_id)
    if cycle_id is None:
        raise HttpError(404, "Register not found")
    c = await con.fetchrow(
        "SELECT status, top_min, ref_version_id FROM risk_cycles WHERE id = $1 FOR SHARE", cycle_id
    )
    r = await con.fetchrow("SELECT company_id, status FROM cycle_companies WHERE id = $1 FOR UPDATE", cc_id)
    if c is None or r is None:
        raise HttpError(404, "Register not found")
    return {
        "id": cc_id,
        "cycleId": cycle_id,
        "companyId": r["company_id"],
        "status": r["status"],
        "cycleStatus": c["status"],
        "topMin": c["top_min"],
        "refVersionId": c["ref_version_id"],
    }


def assert_write(user: User, reg: dict) -> None:
    rules.assert_can_write(user, reg["companyId"], reg["status"], reg["cycleStatus"])


# ---------- reads ----------


@router.get("/cycle-companies")
async def list_registers(user: User = Depends(current_user)):
    """Registers of published cycles; a risk manager gets only their own company's."""
    if user.role == "risk_manager" and not user.companyId:
        return {"registers": []}
    async with db.connect() as con:
        rows = await con.fetch(
            """SELECT cc.*, c.title, c.year, c.status AS cycle_status, c.due_date, c.top_min,
                      co.name AS company_name,
                      (SELECT count(*) FROM risk_items i WHERE i.cycle_company_id = cc.id) AS item_count,
                      (SELECT count(*) FROM risk_items i WHERE i.cycle_company_id = cc.id AND i.is_top)
                        AS top_count
               FROM cycle_companies cc
               JOIN risk_cycles c ON c.id = cc.cycle_id
               JOIN companies co ON co.id = cc.company_id
               WHERE cc.status <> 'draft' AND c.status <> 'draft' AND ($1::text IS NULL OR cc.company_id = $1)
               ORDER BY c.year DESC, c.created_at DESC, co."order" """,
            user.companyId if user.role == "risk_manager" else None,
        )
    today = db.ulaanbaatar_today()
    return {
        "registers": [
            {
                "id": r["id"],
                "cycleId": r["cycle_id"],
                "cycleTitle": r["title"],
                "year": r["year"],
                "cycleStatus": r["cycle_status"],
                "companyName": r["company_name"],
                "status": r["status"],
                "dueDate": db.day(r["due_date"]),
                "topMin": r["top_min"],
                "topCount": r["top_count"],
                "itemCount": r["item_count"],
                "openedAt": db.iso(r["opened_at"]),
                "submittedAt": db.iso(r["submitted_at"]),
                "overdue": rules.is_overdue(db.day(r["due_date"]), r["status"], today),
            }
            for r in rows
        ]
    }


async def load_ref(con, ref_id: str) -> dict:
    types = await con.fetch(
        'SELECT id, code, label, description FROM ref_risk_types WHERE ref_version_id = $1 ORDER BY "order"',
        ref_id,
    )
    responses = await con.fetch(
        """SELECT id, code, label, label_en AS "labelEn", description FROM ref_response_types
           WHERE ref_version_id = $1 ORDER BY "order" """,
        ref_id,
    )
    scales = await con.fetch(
        """SELECT kind, score, label, description, frequency FROM ref_scales
           WHERE ref_version_id = $1 ORDER BY kind, score""",
        ref_id,
    )
    cells = await con.fetch(
        "SELECT likelihood, impact, rank, grade_code FROM ref_matrix_cells WHERE ref_version_id = $1", ref_id
    )
    grades = await con.fetch(
        "SELECT code, label, description, color FROM ref_grades WHERE ref_version_id = $1 ORDER BY code",
        ref_id,
    )
    return {
        "riskTypes": [dict(r) for r in types],
        "responseTypes": [dict(r) for r in responses],
        "scales": [dict(r) for r in scales],
        "matrixCells": [
            {
                "likelihood": r["likelihood"],
                "impact": r["impact"],
                "rank": r["rank"],
                "gradeCode": r["grade_code"],
            }
            for r in cells
        ],
        "grades": [dict(r) for r in grades],
    }


async def get_register(user: User, cc_id: str) -> dict:
    async with db.tx("repeatable_read") as con:
        cc = await con.fetchrow(
            """SELECT cc.*, co.name AS company_name FROM cycle_companies cc
               JOIN companies co ON co.id = cc.company_id WHERE cc.id = $1""",
            cc_id,
        )
        if cc is None:
            raise HttpError(404, "Register not found")
        cycle = await con.fetchrow("SELECT * FROM risk_cycles WHERE id = $1", cc["cycle_id"])
        rules.assert_can_read(user, cc["company_id"], cc["status"], cycle["status"])
        columns = await load_columns(con, cycle["id"], enabled_only=True)
        items = [
            to_item(r)
            for r in await con.fetch(
                "SELECT * FROM risk_items WHERE cycle_company_id = $1 ORDER BY seq", cc_id
            )
        ]
        ref = await load_ref(con, cycle["ref_version_id"])
    due = db.day(cycle["due_date"])
    return {
        "id": cc["id"],
        "status": cc["status"],
        "companyId": cc["company_id"],
        "companyName": cc["company_name"],
        "openedAt": db.iso(cc["opened_at"]),
        "submittedAt": db.iso(cc["submitted_at"]),
        "cycle": {
            "id": cycle["id"],
            "title": cycle["title"],
            "year": cycle["year"],
            "status": cycle["status"],
            "dueDate": due,
            "topMin": cycle["top_min"],
        },
        "columns": columns,
        "items": items,
        "ref": ref,
        "overdue": rules.is_overdue(due, cc["status"], db.ulaanbaatar_today()),
        "writable": rules.can_write(user, cc["company_id"], cc["status"], cycle["status"]),
        "revision": revision_of([cc["status"], cycle["status"], [[i["id"], i["updatedAt"]] for i in items]]),
    }


@router.get("/cycle-companies/{cc_id}")
async def read_register(cc_id: str, user: User = Depends(current_user)):
    return {"register": await get_register(user, parse_id(cc_id))}


# ---------- writes ----------


@router.post("/cycle-companies/{cc_id}/items", status_code=201)
async def create_item(cc_id: str, _body: Empty, user: User = Depends(manager_json)):
    """An empty item with the next №; the first one moves the register open → in_progress."""
    cc_id = parse_id(cc_id)
    async with db.tx() as con:
        reg = await lock_register(con, cc_id)
        assert_write(user, reg)
        seq = await con.fetchval(
            "SELECT coalesce(max(seq), 0) + 1 FROM risk_items WHERE cycle_company_id = $1", cc_id
        )
        now = db.now()
        row = await con.fetchrow(
            """INSERT INTO risk_items (id, cycle_company_id, seq, updated_by, updated_at, created_at)
               VALUES ($1, $2, $3, $4, $5, $5) RETURNING *""",
            db.new_id(),
            cc_id,
            seq,
            user.id,
            now,
        )
        await audit(
            con, user, row["id"], "create", entity="risk_item", comment=f"cycle_company={cc_id}; №{seq}"
        )
        status = reg["status"]
        if status == "open":
            rules.assert_transition("open", "in_progress")
            await con.execute("UPDATE cycle_companies SET status = 'in_progress' WHERE id = $1", cc_id)
            await audit(
                con,
                user,
                cc_id,
                "status_change",
                entity="cycle_company",
                from_status="open",
                to_status="in_progress",
            )
            status = "in_progress"
    return {"item": to_item(row), "status": status}


async def register_of(con, item_id: str) -> str:
    cc_id = await con.fetchval("SELECT cycle_company_id FROM risk_items WHERE id = $1", item_id)
    if cc_id is None:
        raise HttpError(404, "Item not found")
    return cc_id


@router.patch("/items/{item_id}")
async def update_item(item_id: str, body: ItemPatch, user: User = Depends(manager_json)):
    """Autosave of changed fields. A stale `updatedAt` is a 409; the score is recomputed here."""
    item_id = parse_id(item_id)
    patch = {k: getattr(body, k) for k in body.model_fields_set if k != "updatedAt"}
    bad_null = [k for k, v in patch.items() if v is None and k not in NULLABLE and k != "customValues"]
    if bad_null:
        raise HttpError(400, "Invalid input", None, [f"{k}: may not be null" for k in bad_null])
    async with db.tx() as con:
        reg = await lock_register(con, await register_of(con, item_id))
        assert_write(user, reg)
        current = await con.fetchrow("SELECT * FROM risk_items WHERE id = $1", item_id)
        if current is None:
            raise HttpError(404, "Item not found")
        if db.iso(current["updated_at"]) != body.updatedAt:
            raise HttpError(409, "Stale item", mn.register.stale)
        for field, table in (("typeId", "ref_risk_types"), ("responseTypeId", "ref_response_types")):
            if patch.get(field):
                ok = await con.fetchval(
                    f"SELECT 1 FROM {table} WHERE id = $1 AND ref_version_id = $2",
                    patch[field],
                    reg["refVersionId"],
                )
                if not ok:
                    raise HttpError(400, f"Unknown {field}", None, [mn.register.bad_ref])
        sets: dict = {COLUMNS[k]: v for k, v in patch.items() if k in COLUMNS}
        for k in DATES:
            if sets.get(k) is not None:
                sets[k] = date.fromisoformat(sets[k])
        if patch.get("customValues") is not None:
            cols = [c for c in await load_columns(con, reg["cycleId"]) if c["section"] == "custom"]
            errors = rules.custom_value_errors(cols, patch["customValues"])
            if errors:
                raise HttpError(400, "Invalid custom values", None, errors)
            custom = dict(current["custom_values"] or {})
            for k, v in patch["customValues"].items():
                if v is None:
                    custom.pop(k, None)
                else:
                    custom[k] = v
            sets["custom_values"] = custom
        likelihood = patch["likelihood"] if "likelihood" in patch else current["likelihood"]
        impact = patch["impact"] if "impact" in patch else current["impact"]
        cells = []
        if likelihood is not None and impact is not None:
            cells = [
                {
                    "likelihood": r["likelihood"],
                    "impact": r["impact"],
                    "rank": r["rank"],
                    "gradeCode": r["grade_code"],
                }
                for r in await con.fetch(
                    "SELECT * FROM ref_matrix_cells WHERE ref_version_id = $1", reg["refVersionId"]
                )
            ]
        sets.update(rules.compute_score(cells, likelihood, impact))
        sets["updated_by"] = user.id
        sets["updated_at"] = db.now()
        names = list(sets)
        assignments = ", ".join(f'"{n}" = ${i + 2}' for i, n in enumerate(names))
        row = await con.fetchrow(
            f"UPDATE risk_items SET {assignments} WHERE id = $1 RETURNING *", item_id, *sets.values()
        )
    return {"item": to_item(row)}


@router.delete("/items/{item_id}", status_code=204)
async def delete_item(item_id: str, user: User = Depends(manager_write)):
    item_id = parse_id(item_id)
    async with db.tx() as con:
        cc_id = await register_of(con, item_id)
        assert_write(user, await lock_register(con, cc_id))
        seq = await con.fetchval("DELETE FROM risk_items WHERE id = $1 RETURNING seq", item_id)
        if seq is None:
            raise HttpError(404, "Item not found")
        await audit(
            con, user, item_id, "delete", entity="risk_item", comment=f"cycle_company={cc_id}; №{seq}"
        )
    return Response(status_code=204)


@router.post("/cycle-companies/{cc_id}/submit")
async def submit(cc_id: str, user: User = Depends(manager_write)):
    """in_progress → sent. 400 lists every unmet rule; 409 when sent already or the cycle is closed."""
    cc_id = parse_id(cc_id)
    async with db.tx() as con:
        reg = await lock_register(con, cc_id)
        assert_write(user, reg)
        columns = await load_columns(con, reg["cycleId"], enabled_only=True)
        items = [
            to_item(r) for r in await con.fetch("SELECT * FROM risk_items WHERE cycle_company_id = $1", cc_id)
        ]
        accept_ids = {
            r["id"]
            for r in await con.fetch(
                "SELECT id FROM ref_response_types WHERE ref_version_id = $1 AND code = $2",
                reg["refVersionId"],
                rules.ACCEPT_CODE,
            )
        }
        errors = rules.submit_errors(items, columns, reg["topMin"], accept_ids)
        if errors:
            raise HttpError(400, "Register is not ready to submit", mn.register.submit_failed, errors)
        rules.assert_transition(reg["status"], "sent")
        await con.execute(
            "UPDATE cycle_companies SET status = 'sent', submitted_at = $2 WHERE id = $1", cc_id, db.now()
        )
        await audit(
            con, user, cc_id, "submit", entity="cycle_company", from_status=reg["status"], to_status="sent"
        )
    return {"register": await get_register(user, cc_id)}
