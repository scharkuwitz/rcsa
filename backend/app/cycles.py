"""Cycle setup (auditor only): list, create, edit info/columns/companies, publish, close, delete."""

import base64
import hashlib
import json
import re
from datetime import date
from typing import Annotated

import asyncpg
from fastapi import APIRouter, Depends, Response
from pydantic import AfterValidator, BaseModel, ConfigDict, Field

from . import db, mn, rules
from .http import HttpError, User, auditor, auditor_json, auditor_write, parse_id

router = APIRouter(prefix="/api")

# ---------- request bodies ----------

_CTRL = re.compile(r"[\x00-\x1f\x7f]")
_CTRL_MULTI = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


def _one_line(s: str) -> str:
    if _CTRL.search(s):
        raise ValueError("Control characters are not allowed")
    return s


def _multi_line(s: str) -> str:
    if _CTRL_MULTI.search(s):
        raise ValueError("Control characters are not allowed")
    return s


def _date(s: str) -> str:
    if not rules.is_date(s):
        raise ValueError("Invalid date")
    return s


def _title(s: str) -> str:
    s = _one_line(s).strip()
    if not 1 <= len(s) <= 200:
        raise ValueError("Title must be 1-200 characters")
    return s


def _note(s: str | None) -> str | None:
    if s is None:
        return None
    return _multi_line(s).strip() or None


DateStr = Annotated[str, Field(max_length=10), AfterValidator(_date)]
Title = Annotated[str, Field(max_length=400), AfterValidator(_title)]
Note = Annotated[str | None, Field(max_length=2000), AfterValidator(_note)]
Year = Annotated[int, Field(ge=2000, le=2100, strict=True)]
TopMin = Annotated[int, Field(ge=0, le=100, strict=True)]
Revision = Annotated[str, Field(max_length=64)]
Id = Annotated[str, Field(pattern=r"^[\w-]{1,64}$")]


class Strict(BaseModel):
    model_config = ConfigDict(extra="forbid")


class CycleInfo(Strict):
    year: Year
    title: Title
    startDate: DateStr  # noqa: N815
    dueDate: DateStr  # noqa: N815
    topMin: TopMin  # noqa: N815
    note: Note


class CyclePatch(Strict):
    revision: Revision
    year: Year | None = None
    title: Title | None = None
    startDate: DateStr | None = None  # noqa: N815
    dueDate: DateStr | None = None  # noqa: N815
    topMin: TopMin | None = None  # noqa: N815
    note: Note = None


class RevisionBody(Strict):
    revision: Revision


class Option(Strict):
    code: Annotated[str, Field(min_length=1, max_length=20), AfterValidator(_one_line)]
    label: Annotated[str, Field(min_length=1, max_length=100), AfterValidator(_one_line)]


class ColumnIn(Strict):
    key: Annotated[str, Field(max_length=60), AfterValidator(_one_line)]
    label: Annotated[str, Field(max_length=200), AfterValidator(_one_line)]
    dataType: Annotated[str, Field(max_length=20)]  # noqa: N815
    isRequired: bool  # noqa: N815
    isEnabled: bool  # noqa: N815
    options: Annotated[list[Option], Field(max_length=50)] | None = None
    help: Annotated[str, Field(max_length=1000), AfterValidator(_multi_line)] | None = None


class ColumnsBody(Strict):
    revision: Revision
    columns: Annotated[list[ColumnIn], Field(min_length=1, max_length=60)]


class CompaniesBody(Strict):
    revision: Revision
    companyIds: Annotated[list[Id], Field(max_length=1000)]  # noqa: N815


# ---------- helpers ----------


def to_column(r) -> dict:
    return {
        "key": r["key"],
        "label": r["label"],
        "section": r["section"],
        "dataType": r["data_type"],
        "isRequired": r["is_required"],
        "isEnabled": r["is_enabled"],
        "isSystem": r["is_system"],
        "isLocked": r["is_locked"],
        "options": r["options"] if isinstance(r["options"], list) else None,
        "help": r["help"],
    }


def revision_of(value) -> str:
    digest = hashlib.sha256(json.dumps(value, ensure_ascii=False).encode()).digest()
    return base64.urlsafe_b64encode(digest).decode()[:22]


def columns_revision(cols: list[dict]) -> str:
    keys = ("key", "label", "dataType", "isEnabled", "isRequired", "options", "help")
    return revision_of([[c[k] for k in keys] for c in cols])


def companies_revision(company_ids: list[str]) -> str:
    return revision_of(sorted(company_ids))


def info_of(c) -> dict:
    return {
        "year": c["year"],
        "title": c["title"],
        "startDate": c["start_date"].isoformat(),
        "dueDate": c["due_date"].isoformat(),
        "topMin": c["top_min"],
        "note": c["note"],
    }


def info_revision(c) -> str:
    return revision_of(list(info_of(c).values()))


def assert_revision(expected: str, actual: str) -> None:
    if expected != actual:
        raise HttpError(409, "Stale revision", mn.cycle.stale_edit)


async def lock_cycle(con: asyncpg.Connection, cycle_id: str) -> str:
    """Locks the cycle row for the transaction and returns its status."""
    status = await con.fetchval("SELECT status FROM risk_cycles WHERE id = $1 FOR UPDATE", cycle_id)
    if status is None:
        raise HttpError(404, "Cycle not found")
    return status


async def audit(con, user: User, entity_id: str, action: str, *, entity="risk_cycle", **kw) -> None:
    await con.execute(
        """INSERT INTO audit_logs (id, entity, entity_id, action, from_status, to_status, comment, user_id, at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9)""",
        db.new_id(),
        entity,
        entity_id,
        action,
        kw.get("from_status"),
        kw.get("to_status"),
        kw.get("comment"),
        user.id,
        db.now(),
    )


async def load_columns(con, cycle_id: str, enabled_only=False) -> list[dict]:
    rows = await con.fetch(
        "SELECT * FROM cycle_columns WHERE cycle_id = $1"
        + (" AND is_enabled" if enabled_only else "")
        + ' ORDER BY "order"',
        cycle_id,
    )
    return [to_column(r) for r in rows]


def check_dates(start: str, due: str) -> None:
    if date.fromisoformat(due) < date.fromisoformat(start):
        raise HttpError(400, "Due date before start date", mn.cycle.due_before_start)


# ---------- reads ----------


@router.get("/cycles")
async def list_cycles(_: User = Depends(auditor)):
    async with db.tx("repeatable_read") as con:
        cycles = await con.fetch("SELECT * FROM risk_cycles ORDER BY year DESC, created_at DESC")
        counts = await con.fetch("SELECT cycle_id, status, count(*) AS n FROM cycle_companies GROUP BY 1, 2")
        grades = await con.fetch(
            """SELECT cc.cycle_id, i.grade, count(*) AS n FROM risk_items i
               JOIN cycle_companies cc ON cc.id = i.cycle_company_id GROUP BY 1, 2"""
        )
    by_cycle: dict[str, dict[str, int]] = {}
    for r in counts:
        by_cycle.setdefault(r["cycle_id"], {})[r["status"]] = r["n"]
    # Items per grade code; unscored items count under "".
    by_grade: dict[str, dict[str, int]] = {}
    for r in grades:
        by_grade.setdefault(r["cycle_id"], {})[r["grade"] or ""] = r["n"]
    return {
        "cycles": [
            {
                "id": c["id"],
                "year": c["year"],
                "title": c["title"],
                "status": c["status"],
                "startDate": db.day(c["start_date"]),
                "dueDate": db.day(c["due_date"]),
                "sentAt": db.iso(c["sent_at"]),
                "closedAt": db.iso(c["closed_at"]),
                "companyCount": sum(by_cycle.get(c["id"], {}).values()),
                "companiesByStatus": by_cycle.get(c["id"], {}),
                "itemsByGrade": by_grade.get(c["id"], {}),
            }
            for c in cycles
        ]
    }


async def get_cycle(cycle_id: str) -> dict:
    async with db.tx("repeatable_read") as con:
        c = await con.fetchrow(
            """SELECT c.*, v.name AS ref_name FROM risk_cycles c
               JOIN ref_versions v ON v.id = c.ref_version_id WHERE c.id = $1""",
            cycle_id,
        )
        if c is None:
            raise HttpError(404, "Cycle not found")
        col_rows = await con.fetch(
            'SELECT * FROM cycle_columns WHERE cycle_id = $1 ORDER BY "order"', cycle_id
        )
        companies = await con.fetch(
            """SELECT cc.id, cc.company_id, cc.status, cc.opened_at, co.name FROM cycle_companies cc
               JOIN companies co ON co.id = cc.company_id WHERE cc.cycle_id = $1 ORDER BY co."order" """,
            cycle_id,
        )
    columns = [to_column(r) for r in col_rows]
    company_ids = [r["company_id"] for r in companies]
    col_rev, comp_rev, inf_rev = columns_revision(columns), companies_revision(company_ids), info_revision(c)
    return {
        **info_of(c),
        "id": c["id"],
        "status": c["status"],
        "refVersion": {"id": c["ref_version_id"], "name": c["ref_name"]},
        "sentAt": db.iso(c["sent_at"]),
        "closedAt": db.iso(c["closed_at"]),
        "createdAt": db.iso(c["created_at"]),
        "columns": [
            {"id": r["id"], "order": r["order"], **col} for r, col in zip(col_rows, columns, strict=True)
        ],
        "infoRevision": inf_rev,
        "columnsRevision": col_rev,
        "companiesRevision": comp_rev,
        # The reference version is part of what a publish confirms (a reference save moves drafts).
        "revision": revision_of([inf_rev, col_rev, comp_rev, c["ref_version_id"]]),
        "companies": [
            {
                "id": r["id"],
                "companyId": r["company_id"],
                "companyName": r["name"],
                "status": r["status"],
                "openedAt": db.iso(r["opened_at"]),
            }
            for r in companies
        ],
    }


@router.get("/cycles/{cycle_id}")
async def read_cycle(cycle_id: str, _: User = Depends(auditor)):
    return {"cycle": await get_cycle(parse_id(cycle_id))}


@router.get("/auditor/companies")
async def active_companies(_: User = Depends(auditor)):
    async with db.connect() as con:
        rows = await con.fetch(
            'SELECT id, code, name, short_name FROM companies WHERE is_active ORDER BY "order"'
        )
    return {
        "companies": [
            {"id": r["id"], "code": r["code"], "name": r["name"], "shortName": r["short_name"]} for r in rows
        ]
    }


# ---------- writes ----------


@router.post("/cycles", status_code=201)
async def create_cycle(body: CycleInfo, user: User = Depends(auditor_json)):
    """A draft with the default columns, the current reference version and every active company."""
    check_dates(body.startDate, body.dueDate)
    cycle_id = db.new_id()
    async with db.tx() as con:
        ref_id = await lock_current_reference(con)
        await con.execute(
            """INSERT INTO risk_cycles (id, year, title, start_date, due_date, top_min, note,
                 ref_version_id, created_by, created_at)
               VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)""",
            cycle_id,
            body.year,
            body.title,
            date.fromisoformat(body.startDate),
            date.fromisoformat(body.dueDate),
            body.topMin,
            body.note,
            ref_id,
            user.id,
            db.now(),
        )
        await insert_columns(con, cycle_id, rules.DEFAULT_COLUMNS)
        company_ids = await con.fetch("SELECT id FROM companies WHERE is_active")
        await con.executemany(
            "INSERT INTO cycle_companies (id, cycle_id, company_id, status) VALUES ($1, $2, $3, 'draft')",
            [(db.new_id(), cycle_id, r["id"]) for r in company_ids],
        )
        await audit(con, user, cycle_id, "create", to_status="draft")
    return {"id": cycle_id}


async def lock_current_reference(con) -> str:
    """The current reference version, share-locked until commit so a reference save waits for this
    transaction (and then moves the new draft too). A save that commits while we wait turns the row
    we waited on non-current: the next statement sees the new current version."""
    for _ in range(3):
        ref_id = await con.fetchval("SELECT id FROM ref_versions WHERE is_current FOR SHARE")
        if ref_id is not None:
            return ref_id
    raise HttpError(409, "No current reference version")


async def insert_columns(con, cycle_id: str, columns: list[dict]) -> None:
    await con.executemany(
        """INSERT INTO cycle_columns (id, cycle_id, key, label, section, is_required, is_enabled, "order",
             data_type, options, is_system, is_locked, help)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13)""",
        [
            (
                db.new_id(),
                cycle_id,
                c["key"],
                c["label"],
                c["section"],
                c["isRequired"],
                c["isEnabled"],
                i + 1,
                c["dataType"],
                c.get("options"),
                c["isSystem"],
                c["isLocked"],
                c.get("help"),
            )
            for i, c in enumerate(columns)
        ],
    )


@router.patch("/cycles/{cycle_id}")
async def update_info(cycle_id: str, body: CyclePatch, user: User = Depends(auditor_json)):
    """Draft: every field; open: due date and note only; closed: 409."""
    cycle_id = parse_id(cycle_id)
    patch = {k: getattr(body, k) for k in body.model_fields_set if k != "revision"}
    async with db.tx() as con:
        status = await lock_cycle(con, cycle_id)
        current = await con.fetchrow("SELECT * FROM risk_cycles WHERE id = $1", cycle_id)
        if status != "closed":
            assert_revision(body.revision, info_revision(current))
        values = info_of(current)
        changed = [k for k, v in patch.items() if not (v is None and k != "note") and v != values[k]]
        rules.assert_info_editable(status, changed)
        if changed:
            new = {**values, **{k: patch[k] for k in changed}}
            check_dates(new["startDate"], new["dueDate"])
            await con.execute(
                """UPDATE risk_cycles SET year = $2, title = $3, start_date = $4, due_date = $5,
                     top_min = $6, note = $7 WHERE id = $1""",
                cycle_id,
                new["year"],
                new["title"],
                date.fromisoformat(new["startDate"]),
                date.fromisoformat(new["dueDate"]),
                new["topMin"],
                new["note"],
            )
            await audit(con, user, cycle_id, "update", comment="info: " + ",".join(changed))
    return {"cycle": await get_cycle(cycle_id)}


@router.put("/cycles/{cycle_id}/columns")
async def replace_columns(cycle_id: str, body: ColumnsBody, user: User = Depends(auditor_json)):
    cycle_id = parse_id(cycle_id)
    async with db.tx() as con:
        rules.assert_draft(await lock_cycle(con, cycle_id))
        existing = await load_columns(con, cycle_id)
        assert_revision(body.revision, columns_revision(existing))
        system = [c for c in existing if c["isSystem"]]
        merged = rules.merge_columns([c.model_dump() for c in body.columns], system)
        errors = rules.validate_columns(merged, system)
        if errors:
            raise HttpError(400, "Invalid columns", None, errors)
        await con.execute("DELETE FROM cycle_columns WHERE cycle_id = $1", cycle_id)
        await insert_columns(con, cycle_id, merged)
        await audit(con, user, cycle_id, "update", comment="columns")
    return {"cycle": await get_cycle(cycle_id)}


@router.put("/cycles/{cycle_id}/companies")
async def replace_companies(cycle_id: str, body: CompaniesBody, user: User = Depends(auditor_json)):
    cycle_id = parse_id(cycle_id)
    ids = body.companyIds
    if len(set(ids)) != len(ids):
        raise HttpError(400, "Duplicate company", None, [mn.cycle.duplicate_company])
    async with db.tx() as con:
        status = await lock_cycle(con, cycle_id)
        current = await con.fetch("SELECT id, company_id FROM cycle_companies WHERE cycle_id = $1", cycle_id)
        current_ids = [r["company_id"] for r in current]
        rules.assert_company_change_allowed(status, current_ids, ids)
        assert_revision(body.revision, companies_revision(current_ids))
        added = [i for i in ids if i not in set(current_ids)]
        if added:
            found = await con.fetchval(
                "SELECT count(*) FROM companies WHERE id = ANY($1) AND is_active", added
            )
            if found != len(added):
                raise HttpError(400, "Unknown company", None, [mn.cycle.unknown_company])
        removed = [r["id"] for r in current if r["company_id"] not in set(ids)]
        if removed:
            await con.execute("DELETE FROM cycle_companies WHERE id = ANY($1)", removed)
        if added:
            await con.executemany(
                "INSERT INTO cycle_companies (id, cycle_id, company_id, status) VALUES ($1, $2, $3, 'draft')",
                [(db.new_id(), cycle_id, cid) for cid in added],
            )
        await audit(con, user, cycle_id, "update", comment="companies")
    return {"cycle": await get_cycle(cycle_id)}


@router.delete("/cycles/{cycle_id}", status_code=204)
async def delete_cycle(cycle_id: str, user: User = Depends(auditor_write)):
    cycle_id = parse_id(cycle_id)
    async with db.tx() as con:
        rules.assert_draft(await lock_cycle(con, cycle_id))
        await con.execute("DELETE FROM risk_cycles WHERE id = $1", cycle_id)
        await audit(con, user, cycle_id, "delete", from_status="draft")
    return Response(status_code=204)


@router.post("/cycles/{cycle_id}/publish")
async def publish(cycle_id: str, body: RevisionBody, user: User = Depends(auditor_json)):
    """Draft → open; columns, reference version and company set freeze. Body names the confirmed revision."""
    cycle_id = parse_id(cycle_id)
    async with db.tx() as con:
        status = await lock_cycle(con, cycle_id)
        c = await con.fetchrow("SELECT * FROM risk_cycles WHERE id = $1", cycle_id)
        columns = await load_columns(con, cycle_id)
        companies = await con.fetch(
            "SELECT id, company_id, status FROM cycle_companies WHERE cycle_id = $1", cycle_id
        )
        if status == "draft":
            revision = revision_of(
                [
                    info_revision(c),
                    columns_revision(columns),
                    companies_revision([r["company_id"] for r in companies]),
                    c["ref_version_id"],
                ]
            )
            assert_revision(body.revision, revision)
        rules.assert_draft(status)
        errors = rules.publish_errors(c["start_date"], c["due_date"], len(companies), columns)
        if errors:
            raise HttpError(400, "Cycle is not ready to publish", mn.cycle.publish_failed, errors)
        now = db.now()
        await con.execute("UPDATE risk_cycles SET status = 'open', sent_at = $2 WHERE id = $1", cycle_id, now)
        await con.execute(
            "UPDATE cycle_companies SET status = 'open', opened_at = $2 WHERE cycle_id = $1", cycle_id, now
        )
        await audit(con, user, cycle_id, "publish", from_status="draft", to_status="open")
        for r in companies:
            await audit(
                con,
                user,
                r["id"],
                "status_change",
                entity="cycle_company",
                from_status=r["status"],
                to_status="open",
            )
    return {"cycle": await get_cycle(cycle_id)}


@router.post("/cycles/{cycle_id}/close")
async def close(cycle_id: str, user: User = Depends(auditor_write)):
    cycle_id = parse_id(cycle_id)
    async with db.tx() as con:
        rules.assert_can_close(await lock_cycle(con, cycle_id))
        await con.execute(
            "UPDATE risk_cycles SET status = 'closed', closed_at = $2 WHERE id = $1", cycle_id, db.now()
        )
        await audit(con, user, cycle_id, "close", from_status="open", to_status="closed")
    return {"cycle": await get_cycle(cycle_id)}
