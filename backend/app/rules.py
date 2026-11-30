"""Pure business rules (no I/O): cycle setup, the register status machine, validation, scoring.

The services apply them inside a transaction that holds a row lock; tests/test_rules.py covers them.
"""

import json
import math
import re
from datetime import date
from pathlib import Path

from . import mn
from .http import HttpError, User

# ---------- columns ----------

DEFAULT_COLUMNS: list[dict] = json.loads(
    (Path(__file__).parent / "data" / "default_columns.json").read_text(encoding="utf-8")
)
CUSTOM_DATA_TYPES = ("text", "longtext", "number", "date", "select", "boolean")
CUSTOM_KEY_RE = re.compile(r"^custom_[a-z0-9_]{1,50}$")


def merge_columns(inputs: list[dict], system_columns: list[dict]) -> list[dict]:
    """System columns keep their template fields; the client only toggles and orders them."""
    system = {c["key"]: c for c in system_columns if c["isSystem"]}
    out = []
    for c in inputs:
        sys = system.get(c["key"])
        if sys:
            out.append({**sys, "isEnabled": c["isEnabled"], "isRequired": c["isRequired"]})
            continue
        options = None
        if c["dataType"] == "select":
            options = [
                {"code": o["code"].strip(), "label": o["label"].strip()} for o in c.get("options") or []
            ]
        out.append(
            {
                "key": c["key"],
                "label": c["label"].strip(),
                "section": "custom",
                "dataType": c["dataType"],
                "isRequired": c["isRequired"],
                "isEnabled": c["isEnabled"],
                "isSystem": False,
                "isLocked": False,
                "options": options,
                "help": (c.get("help") or "").strip() or None,
            }
        )
    return out


def structural_column_errors(columns: list[dict]) -> list[str]:
    v = mn.cycle
    errors, seen = [], set()
    for c in columns:
        if c["key"] in seen:
            errors.append(v.duplicate_key(c["key"]))
        seen.add(c["key"])
        if c["dataType"] == "select":
            opts = c.get("options") or []
            if not opts or any(not o["label"] or not o["code"] for o in opts):
                errors.append(v.select_no_options(c["label"]))
            elif len({o["code"] for o in opts}) != len(opts) or len({o["label"] for o in opts}) != len(opts):
                errors.append(v.duplicate_option(c["label"]))
    return errors


def validate_columns(columns: list[dict], system_columns: list[dict]) -> list[str]:
    v = mn.cycle
    errors = structural_column_errors(columns)
    by_key = {c["key"]: c for c in columns}
    system_keys = set()
    for sys in (c for c in system_columns if c["isSystem"]):
        system_keys.add(sys["key"])
        c = by_key.get(sys["key"])
        if not c:
            errors.append(v.system_missing(sys["label"]))
            continue
        if c["dataType"] != sys["dataType"] or c["section"] != sys["section"] or not c["isSystem"]:
            errors.append(v.system_changed(sys["label"]))
        if sys["isLocked"] and (not c["isEnabled"] or c["isRequired"] != sys["isRequired"]):
            errors.append(v.locked_changed(sys["label"]))
    for c in columns:
        if not c["label"]:
            errors.append(v.empty_label)
        if c["dataType"] == "computed" and c["isRequired"]:
            errors.append(v.computed_required(c["label"]))
        if not c["isEnabled"] and c["isRequired"]:
            errors.append(v.disabled_required(c["label"]))
        if c["key"] not in system_keys:
            if not CUSTOM_KEY_RE.match(c["key"]):
                errors.append(v.bad_custom_key(c["key"]))
            if c["dataType"] not in CUSTOM_DATA_TYPES:
                errors.append(v.bad_custom_type(c["label"] or c["key"]))
    return list(dict.fromkeys(errors))


# ---------- cycle status ----------

OPEN_EDITABLE = ("dueDate", "note")


def _conflict(reason: str, message: str) -> HttpError:
    return HttpError(409, reason, message)


def assert_not_closed(status: str) -> None:
    if status == "closed":
        raise _conflict("Cycle is closed", mn.cycle.closed)


def assert_draft(status: str) -> None:
    assert_not_closed(status)
    if status != "draft":
        raise _conflict("Cycle is not a draft", mn.cycle.not_draft)


def assert_can_close(status: str) -> None:
    assert_not_closed(status)
    if status != "open":
        raise _conflict("Cycle is not open", mn.cycle.not_open)


def assert_info_editable(status: str, changed: list[str]) -> None:
    """Draft: anything. Open: due date and note only. Closed: nothing."""
    assert_not_closed(status)
    if status == "draft":
        return
    frozen = next((f for f in changed if f not in OPEN_EDITABLE), None)
    if frozen:
        raise _conflict(f"Field {frozen} is frozen", mn.cycle.field_frozen(mn.INFO_LABELS[frozen]))


def assert_company_change_allowed(status: str, current: list[str], new: list[str]) -> None:
    assert_not_closed(status)
    if status != "draft" and set(current) != set(new):
        raise _conflict("Company set is frozen", mn.cycle.company_set_frozen)


def publish_errors(start: date, due: date, company_count: int, columns: list[dict]) -> list[str]:
    errors = []
    if company_count < 1:
        errors.append(mn.cycle.no_companies)
    if due < start:
        errors.append(mn.cycle.due_before_start)
    return errors + structural_column_errors(columns)


# ---------- register ----------

COMPANY_TRANSITIONS = {"draft": ["open"], "open": ["in_progress"], "in_progress": ["sent"], "sent": []}


def assert_transition(a: str, b: str) -> None:
    if b not in COMPANY_TRANSITIONS.get(a, []):
        raise HttpError(409, f"Transition {a} -> {b} not allowed", mn.register.transition(a, b))


def assert_can_read(user: User, company_id: str, status: str, cycle_status: str) -> None:
    """Auditors read any register; a risk manager only their company's, and never a draft (404)."""
    if user.role == "group_auditor":
        return
    if user.role != "risk_manager" or not user.companyId or user.companyId != company_id:
        raise HttpError(403, "Forbidden")
    if cycle_status == "draft" or status == "draft":
        raise HttpError(404, "Register not published")


def assert_can_write(user: User, company_id: str, status: str, cycle_status: str) -> None:
    if user.role != "risk_manager":
        raise HttpError(403, "Forbidden")
    assert_can_read(user, company_id, status, cycle_status)
    if cycle_status == "closed":
        raise HttpError(409, "Cycle is closed", mn.register.closed)
    if status == "sent":
        raise HttpError(409, "Register was sent", mn.register.sent)
    if cycle_status != "open" or status not in ("open", "in_progress"):
        raise HttpError(409, "Register is not writable")


def can_write(user: User, company_id: str, status: str, cycle_status: str) -> bool:
    try:
        assert_can_write(user, company_id, status, cycle_status)
        return True
    except HttpError:
        return False


def is_overdue(due_date: str, status: str, today: str) -> bool:
    return due_date < today and status != "sent"


SYSTEM_FIELDS = {
    "dept": "dept",
    "type_id": "typeId",
    "risk": "risk",
    "cause": "cause",
    "description": "description",
    "current_control": "currentControl",
    "likelihood": "likelihood",
    "impact": "impact",
    "response_type_id": "responseTypeId",
    "action": "action",
    "owner": "owner",
    "due_date": "dueDate",
    "is_top": "isTop",
}


def value_of(item: dict, key: str):
    field = SYSTEM_FIELDS.get(key)
    return item[field] if field else item["customValues"].get(key)


def is_filled(value) -> bool:
    if value is None:
        return False
    if isinstance(value, bool):
        return True
    if isinstance(value, str):
        return value.strip() != ""
    if isinstance(value, int | float):
        return math.isfinite(value)
    return False


def missing_columns(item: dict, columns: list[dict]) -> list[dict]:
    return [
        c
        for c in columns
        if c["isEnabled"]
        and c["isRequired"]
        and c["dataType"] != "computed"
        and not is_filled(value_of(item, c["key"]))
    ]


_CTRL = re.compile(r"[\x00-\x1f\x7f]")
_CTRL_MULTI = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")
_DATE = re.compile(r"^(20\d\d|2100)-\d{2}-\d{2}$")


def is_date(s) -> bool:
    if not isinstance(s, str) or not _DATE.match(s):
        return False
    try:
        date.fromisoformat(s)
        return True
    except ValueError:
        return False


def custom_value_errors(columns: list[dict], values: dict) -> list[str]:
    v = mn.register
    by_key = {c["key"]: c for c in columns if c["section"] == "custom" and c["isEnabled"]}
    errors = []
    for key, value in values.items():
        col = by_key.get(key)
        if not col:
            errors.append(v.unknown_column(key))
            continue
        if value is None:
            continue
        t = col["dataType"]
        if t == "text":
            ok = isinstance(value, str) and len(value) <= 500 and not _CTRL.search(value)
        elif t == "longtext":
            ok = isinstance(value, str) and len(value) <= 4000 and not _CTRL_MULTI.search(value)
        elif t == "number":
            ok = (
                isinstance(value, int | float)
                and not isinstance(value, bool)
                and math.isfinite(value)
                and abs(value) <= 1e12
            )
        elif t == "date":
            ok = is_date(value)
        elif t == "boolean":
            ok = isinstance(value, bool)
        elif t == "select":
            if isinstance(value, str) and not any(o["code"] == value for o in col.get("options") or []):
                errors.append(v.bad_option(col["label"]))
                continue
            ok = isinstance(value, str)
        else:
            ok = False
        if not ok:
            errors.append(v.bad_value(col["label"]))
    return errors


def submit_errors(items: list[dict], columns: list[dict], top_min: int) -> list[str]:
    v = mn.register
    errors = [] if items else [v.no_items]
    for item in sorted(items, key=lambda i: i["seq"]):
        errors += [v.missing(item["seq"], c["label"]) for c in missing_columns(item, columns)]
    top = sum(1 for i in items if i["isTop"])
    if top < top_min:
        errors.append(v.top_min(top, top_min))
    return errors


# ---------- scoring ----------


def compute_score(cells: list[dict], likelihood: int | None, impact: int | None) -> dict:
    """level = L x I; rank and grade come from the (non-linear) matrix cell."""
    if likelihood is None or impact is None:
        return {"level": None, "rank": None, "grade": None}
    for n, val in (("likelihood", likelihood), ("impact", impact)):
        if not isinstance(val, int) or not 1 <= val <= 5:
            raise ValueError(f"{n} must be an integer between 1 and 5, got {val}")
    cell = next((c for c in cells if c["likelihood"] == likelihood and c["impact"] == impact), None)
    if cell is None:
        raise ValueError(f"Matrix has no cell for likelihood {likelihood} and impact {impact}")
    return {"level": likelihood * impact, "rank": cell["rank"], "grade": cell["gradeCode"]}
