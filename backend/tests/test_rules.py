"""Pure rules: no DB."""

import json
from datetime import date
from pathlib import Path

import pytest

from app import mn, rules
from app.http import HttpError, User

CELLS = json.loads((Path(__file__).parents[1] / "app" / "data" / "seed.json").read_text(encoding="utf-8"))[
    "matrixCells"
]
AUDITOR = User("a", "a@x", "A", "group_auditor", None)
RM = User("r", "r@x", "R", "risk_manager", "co1")

# Лавлагаа B34:G39: rows are likelihood 5..1, columns impact 1..5.
MATRIX = """
L5: M11 H16 H20 C23 C25
L4: M7  M12 H17 H21 C24
L3: L4  M8  M13 H18 H22
L2: L2  L5  M9  M14 H19
L1: L1  L3  L6  M10 M15
"""


def expected_cells():
    for line in MATRIX.strip().splitlines():
        head, *cells = line.split()
        likelihood = int(head[1])
        for impact, cell in enumerate(cells, start=1):
            yield likelihood, impact, cell[0], int(cell[1:])


@pytest.mark.parametrize(("likelihood", "impact", "grade", "rank"), list(expected_cells()))
def test_all_25_cells(likelihood, impact, grade, rank):
    assert rules.compute_score(CELLS, likelihood, impact) == {
        "level": likelihood * impact,
        "rank": rank,
        "grade": grade,
    }


def test_score_is_null_without_both_inputs():
    assert rules.compute_score(CELLS, None, 3) == {"level": None, "rank": None, "grade": None}
    with pytest.raises(ValueError):
        rules.compute_score(CELLS, 6, 1)


def test_company_transitions():
    allowed = {("draft", "open"), ("open", "in_progress"), ("in_progress", "sent")}
    states = ["draft", "open", "in_progress", "sent", "returned"]
    for a in states:
        for b in states:
            if (a, b) in allowed:
                rules.assert_transition(a, b)
            else:
                with pytest.raises(HttpError) as e:
                    rules.assert_transition(a, b)
                assert e.value.status == 409


def test_register_access():
    rules.assert_can_read(AUDITOR, "co2", "draft", "draft")
    with pytest.raises(HttpError) as e:
        rules.assert_can_read(RM, "co2", "open", "open")
    assert e.value.status == 403
    with pytest.raises(HttpError) as e:
        rules.assert_can_read(RM, "co1", "draft", "draft")
    assert e.value.status == 404
    assert rules.can_write(RM, "co1", "in_progress", "open")
    assert not rules.can_write(AUDITOR, "co1", "in_progress", "open")
    assert not rules.can_write(RM, "co1", "sent", "open")
    assert not rules.can_write(RM, "co1", "open", "closed")


def test_cycle_status_guards():
    rules.assert_info_editable("draft", ["year", "title"])
    rules.assert_info_editable("open", ["dueDate", "note"])
    for status, fields in (("open", ["year"]), ("closed", [])):
        with pytest.raises(HttpError) as e:
            rules.assert_info_editable(status, fields)
        assert e.value.status == 409
    rules.assert_company_change_allowed("open", ["a", "b"], ["b", "a"])
    with pytest.raises(HttpError):
        rules.assert_company_change_allowed("open", ["a"], ["a", "b"])
    with pytest.raises(HttpError):
        rules.assert_can_close("draft")


def system_columns():
    return [{**c, "options": c.get("options")} for c in rules.DEFAULT_COLUMNS]


def as_input(c):
    keys = ("key", "label", "dataType", "isRequired", "isEnabled", "options", "help")
    return {k: c.get(k) for k in keys}


def test_default_columns_are_valid_and_locks_hold():
    system = system_columns()
    merged = rules.merge_columns([as_input(c) for c in system], system)
    assert rules.validate_columns(merged, system) == []

    inputs = [as_input(c) for c in system]
    risk = next(c for c in inputs if c["key"] == "risk")
    risk["isEnabled"] = False
    errors = rules.validate_columns(rules.merge_columns(inputs, system), system)
    assert any("түгжээтэй" in e for e in errors)

    missing = [as_input(c) for c in system if c["key"] != "owner"]
    assert rules.validate_columns(rules.merge_columns(missing, system), system)

    # "Required" follows the template tag, not the client; a hidden column is never required.
    inputs = [as_input(c) for c in system]
    for c in inputs:
        c["isRequired"] = c["key"] == "dept"
        if c["key"] == "cause":
            c["isEnabled"] = False
    merged = {c["key"]: c for c in rules.merge_columns(inputs, system)}
    assert rules.validate_columns(list(merged.values()), system) == []
    assert not merged["dept"]["isRequired"] and not merged["cause"]["isRequired"]
    assert merged["response_type_id"]["isRequired"]


def test_custom_columns():
    system = system_columns()
    good = {
        "key": "custom_note",
        "label": "Тэмдэглэл",
        "dataType": "select",
        "isRequired": False,
        "isEnabled": True,
        "options": [{"code": "a", "label": "A"}],
    }
    bad_key = {**good, "key": "Note"}
    no_options = {**good, "key": "custom_x", "options": []}
    inputs = [as_input(c) for c in system] + [good, bad_key, no_options]
    errors = rules.validate_columns(rules.merge_columns(inputs, system), system)
    assert len(errors) == 2


def test_custom_values():
    cols = [
        {"key": "custom_n", "label": "N", "section": "custom", "dataType": "number", "isEnabled": True},
        {
            "key": "custom_s",
            "label": "S",
            "section": "custom",
            "dataType": "select",
            "isEnabled": True,
            "options": [{"code": "a", "label": "A"}],
        },
    ]
    assert rules.custom_value_errors(cols, {"custom_n": 5, "custom_s": "a"}) == []
    assert rules.custom_value_errors(cols, {"custom_n": None}) == []
    assert len(rules.custom_value_errors(cols, {"custom_n": True, "custom_s": "b", "custom_z": 1})) == 3


def test_submit_errors_list_everything():
    columns = [c for c in system_columns() if c["isEnabled"]]
    blank = {
        "seq": 1,
        "dept": "",
        "typeId": None,
        "risk": "",
        "cause": "",
        "description": "",
        "currentControl": "",
        "likelihood": None,
        "impact": None,
        "responseTypeId": None,
        "action": "",
        "owner": "",
        "dueDate": None,
        "isTop": False,
        "customValues": {},
    }
    errors = rules.submit_errors([blank], columns, top_min=1)
    assert len(errors) == 7  # type, risk, cause, likelihood, impact, response type + the TOP minimum
    assert rules.submit_errors([], columns, top_min=0) == ["Дор хаяж нэг эрсдэл бүртгэнэ үү"]
    # Without the TOP column there is no TOP minimum.
    no_top = [c for c in columns if c["key"] != "is_top"]
    assert len(rules.submit_errors([blank], no_top, top_min=1)) == 6


def test_grades_above_l_need_a_plan():
    columns = [c for c in system_columns() if c["isEnabled"]]
    item = {
        "seq": 2,
        "typeId": "t",
        "risk": "R",
        "cause": "C",
        "likelihood": 3,
        "impact": 4,
        "grade": "H",
        "responseTypeId": "acc",
        "needAction": "no",
        "action": "",
        "owner": "",
        "dueDate": None,
        "isTop": True,
        "customValues": {},
    }
    assert [c["key"] for c in rules.missing_columns(item, columns)] == ["action", "owner", "due_date"]
    assert rules.submit_errors([item], columns, 0, {"acc"}) == [
        '№2: "Эрсдэлийг бууруулах арга хэмжээ ба шинээр ашиглах боломжууд" бөглөөгүй байна',
        '№2: "Хариуцагч" бөглөөгүй байна',
        '№2: "Дуусгах хугацаа" бөглөөгүй байна',
        "№2: M7–C25 эрсдэлд арга хэмжээ заавал",
        "№2: M7–C25 эрсдэлийг хүлээн зөвшөөрөх боломжгүй",
    ]
    low = {**item, "grade": "L", "needAction": "no"}
    assert rules.submit_errors([low], columns, 0, {"acc"}) == []


def test_publish_errors():
    assert rules.publish_errors(date(2099, 2, 1), date(2099, 1, 1), 0, []) == [
        "Дор хаяж нэг компани сонгоно уу",
        "Дуусах огноо эхлэх огнооноос өмнө байж болохгүй",
    ]


SEED = json.loads((Path(__file__).parents[1] / "app" / "data" / "seed.json").read_text(encoding="utf-8"))


def seed_reference() -> dict:
    """The seed's reference data in the shape of a reference edit."""
    return {
        "methodology": SEED["methodology"],
        "terms": [dict(t) for t in SEED["terms"]],
        "riskTypes": [
            {"code": t["code"], "label": t["label"], "description": t["description"]}
            for t in SEED["riskTypes"]
        ],
        "scales": [
            {"kind": kind, "score": s["score"], "label": s["label"], "description": s["description"]}
            for kind, key in (("probability", "probabilityScale"), ("impact", "impactScale"))
            for s in SEED[key]
        ],
        "grades": [
            {"code": g["code"], "label": g["label"], "description": g["description"]} for g in SEED["grades"]
        ],
        "responseTypes": [
            {"code": r["code"], "label": r["label"], "description": r["description"]}
            for r in SEED["responseTypes"]
        ],
        "matrixCells": [dict(c) for c in SEED["matrixCells"]],
    }


TYPES = {t["code"]: t["label"] for t in SEED["riskTypes"]}
RESPONSES = {r["code"] for r in SEED["responseTypes"]}


def test_reference_edit_accepts_the_seed_and_new_types():
    doc = seed_reference()
    assert rules.reference_errors(doc, TYPES, RESPONSES, {}) == []
    doc["riskTypes"].insert(-1, {"code": None, "label": "Шинэ төрөл", "description": ""})
    doc["riskTypes"] = [t for t in doc["riskTypes"] if t["code"] != "hr"]  # unused: may go
    assert rules.reference_errors(doc, TYPES, RESPONSES, {"it": 3}) == []


def test_reference_edit_lists_every_problem():
    doc = seed_reference()
    doc["riskTypes"][0]["label"] = " "
    doc["riskTypes"][1]["label"] = doc["riskTypes"][2]["label"].upper()
    doc["riskTypes"] = [t for t in doc["riskTypes"] if t["code"] != "it"]
    doc["scales"][0]["label"] = ""
    doc["terms"].append({"term": "", "definition": "x"})
    doc["grades"][0]["label"] = ""
    doc["responseTypes"][0]["label"] = ""
    doc["matrixCells"][0]["rank"] = doc["matrixCells"][1]["rank"]
    doc["methodology"] = {**doc["methodology"], "process": ["", "x"]}
    v = mn.reference
    assert rules.reference_errors(doc, TYPES, RESPONSES, {"it": 2}) == [
        v.empty_step,
        v.empty_term,
        v.empty_type,
        v.duplicate_type,
        v.used_type(TYPES["it"], 2),
        v.empty_scale,
        v.empty_grade,
        v.empty_response,
        v.bad_ranks,
    ]


def test_reference_edit_keeps_the_fixed_shape():
    for broken in (
        lambda d: d["scales"].pop(),
        lambda d: d["grades"].pop(),
        lambda d: d["responseTypes"].pop(),
        lambda d: d["matrixCells"].pop(),
        lambda d: d["riskTypes"].append({"code": "nope", "label": "Өөр", "description": ""}),
        lambda d: d["matrixCells"][0].update(gradeCode="X"),
    ):
        doc = seed_reference()
        broken(doc)
        assert mn.reference.bad_structure in rules.reference_errors(doc, TYPES, RESPONSES, {})
    doc = seed_reference()
    doc["matrixCells"][0]["rank"] = 26
    assert rules.reference_errors(doc, TYPES, RESPONSES, {}) == [mn.reference.bad_ranks]


def test_next_version_name():
    assert rules.next_version_name([]) == "v1"
    assert rules.next_version_name(["v1", "v10", "v2", "draft"]) == "v11"
