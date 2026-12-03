"""The methodology and reference page: everyone reads the current version, auditors edit it.

A save never changes a version in place: it writes a new version and makes it current. Published
cycles keep the version they froze at publish; draft cycles move to the new one.
"""

import secrets
from typing import Annotated, Literal

from fastapi import APIRouter, Depends
from pydantic import AfterValidator, Field

from . import db, mn, rules
from .cycles import Strict, _multi_line, _one_line, audit
from .http import HttpError, User, auditor_json, current_user
from .registers import load_ref

router = APIRouter(prefix="/api")

Line = Annotated[str, Field(max_length=300), AfterValidator(lambda s: _one_line(s).strip())]
Text = Annotated[str, Field(max_length=4000), AfterValidator(lambda s: _multi_line(s).strip())]
Code = Annotated[str, Field(pattern=r"^[a-z0-9_]{1,64}$")]
Score = Annotated[int, Field(ge=1, le=5, strict=True)]
GradeCode = Literal["L", "M", "H", "C"]
METHOD_FIELDS = ("goal", "importance", "method", "appetite", "reporting", "note")


class Methodology(Strict):
    goal: Text
    importance: Text
    method: Text
    appetite: Text
    reporting: Text
    note: Text
    process: list[Line] = Field(max_length=12)


class Term(Strict):
    term: Line
    definition: Text


class RiskType(Strict):
    code: Code | None  # None: a type added in this edit
    label: Line
    description: Text


class ScaleRow(Strict):
    kind: Literal["probability", "impact"]
    score: Score
    label: Line
    description: Text
    frequency: Line | None = None


class Grade(Strict):
    code: GradeCode
    label: Line
    description: Text


class ResponseType(Strict):
    code: Code
    label: Line
    description: Text


class Cell(Strict):
    likelihood: Score
    impact: Score
    rank: Annotated[int, Field(ge=-1000, le=1000, strict=True)]
    gradeCode: GradeCode  # noqa: N815


class ReferenceEdit(Strict):
    baseVersion: Annotated[str, Field(max_length=64)]  # noqa: N815
    methodology: Methodology
    terms: list[Term] = Field(max_length=200)
    riskTypes: list[RiskType] = Field(max_length=100)  # noqa: N815
    scales: list[ScaleRow] = Field(max_length=10)
    grades: list[Grade] = Field(max_length=4)
    responseTypes: list[ResponseType] = Field(max_length=10)  # noqa: N815
    matrixCells: list[Cell] = Field(max_length=25)  # noqa: N815


async def type_usage(con) -> dict[str, int]:
    """Risks recorded under each risk-type code, across every cycle and version."""
    rows = await con.fetch(
        """SELECT t.code, count(*) AS n FROM risk_items i JOIN ref_risk_types t ON t.id = i.type_id
           GROUP BY t.code"""
    )
    return {r["code"]: r["n"] for r in rows}


async def current_reference(user: User) -> dict:
    async with db.tx("repeatable_read") as con:
        v = await con.fetchrow("SELECT * FROM ref_versions WHERE is_current")
        if v is None:
            raise HttpError(404, "No current reference version")
        ref = await load_ref(con, v["id"])
        usage = await type_usage(con) if user.role == "group_auditor" else None
    method = v["methodology"] or {}
    return {
        "id": v["id"],
        "version": v["name"],
        "updatedAt": db.iso(v["created_at"]),
        "methodology": {
            **{k: method.get(k, "") for k in METHOD_FIELDS},
            "process": method.get("process", []),
        },
        "terms": v["terms"] or [],
        **ref,
        # Auditors only: a type with risks recorded under it cannot be deleted.
        **({"typeUsage": usage} if usage is not None else {}),
    }


@router.get("/reference")
async def reference(user: User = Depends(current_user)):
    """The current reference version: methodology, glossary, types, scales, matrix, grades, responses."""
    return {"reference": await current_reference(user)}


@router.put("/reference")
async def save_reference(body: ReferenceEdit, user: User = Depends(auditor_json)):
    """Save the edited page as a new current version; `baseVersion` is the version that was edited."""
    doc = body.model_dump()
    async with db.tx() as con:
        base = await con.fetchrow(
            "SELECT id, name, is_current FROM ref_versions WHERE id = $1 FOR UPDATE", body.baseVersion
        )
        if base is None or not base["is_current"]:
            raise HttpError(409, "Reference changed since it was loaded", mn.reference.stale)
        old = await load_ref(con, base["id"])
        old_grades = {g["code"]: g for g in old["grades"]}
        old_responses = {r["code"]: r for r in old["responseTypes"]}
        errors = rules.reference_errors(
            doc,
            {t["code"]: t["label"] for t in old["riskTypes"]},
            set(old_responses),
            await type_usage(con),
        )
        if errors:
            raise HttpError(400, "Invalid reference", mn.reference.save_failed, errors)

        names = [r["name"] for r in await con.fetch("SELECT name FROM ref_versions")]
        ref_id, name = db.new_id(), rules.next_version_name(names)
        await con.execute("UPDATE ref_versions SET is_current = false WHERE id = $1", base["id"])
        await con.execute(
            """INSERT INTO ref_versions (id, name, is_current, created_at, methodology, terms)
               VALUES ($1, $2, true, $3, $4, $5)""",
            ref_id,
            name,
            db.now(),
            doc["methodology"],
            doc["terms"],
        )
        await con.executemany(
            """INSERT INTO ref_risk_types (id, ref_version_id, code, label, description, "order")
               VALUES ($1, $2, $3, $4, $5, $6)""",
            [
                (
                    db.new_id(),
                    ref_id,
                    t["code"] or f"custom_{secrets.token_hex(4)}",
                    t["label"],
                    t["description"],
                    k,
                )
                for k, t in enumerate(doc["riskTypes"], start=1)
            ],
        )
        await con.executemany(
            """INSERT INTO ref_scales (id, ref_version_id, kind, score, label, description, frequency)
               VALUES ($1, $2, $3, $4, $5, $6, $7)""",
            [
                (
                    db.new_id(),
                    ref_id,
                    s["kind"],
                    s["score"],
                    s["label"],
                    s["description"],
                    s["frequency"] or None,
                )
                for s in doc["scales"]
            ],
        )
        await con.executemany(
            """INSERT INTO ref_matrix_cells (id, ref_version_id, likelihood, impact, rank, grade_code)
               VALUES ($1, $2, $3, $4, $5, $6)""",
            [
                (db.new_id(), ref_id, c["likelihood"], c["impact"], c["rank"], c["gradeCode"])
                for c in doc["matrixCells"]
            ],
        )
        await con.executemany(
            """INSERT INTO ref_grades (id, ref_version_id, code, label, description, color)
               VALUES ($1, $2, $3, $4, $5, $6)""",
            [
                (db.new_id(), ref_id, g["code"], g["label"], g["description"], old_grades[g["code"]]["color"])
                for g in doc["grades"]
            ],
        )
        await con.executemany(
            """INSERT INTO ref_response_types (id, ref_version_id, code, label, label_en, description, "order")
               VALUES ($1, $2, $3, $4, $5, $6, $7)""",
            [
                (
                    db.new_id(),
                    ref_id,
                    r["code"],
                    r["label"],
                    old_responses[r["code"]]["labelEn"],
                    r["description"],
                    k,
                )
                for k, r in enumerate(doc["responseTypes"], start=1)
            ],
        )
        # A draft has no items yet and has not frozen its reference: it follows the new version.
        await con.execute("UPDATE risk_cycles SET ref_version_id = $1 WHERE status = 'draft'", ref_id)
        await audit(con, user, ref_id, "create", entity="ref_version", comment=f"{base['name']} -> {name}")
    return {"reference": await current_reference(user)}
