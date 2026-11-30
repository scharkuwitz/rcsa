"""Pure rules: no DB."""

import json
from datetime import date
from pathlib import Path

import pytest

from app import rules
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
    return [{**c, "options": None} for c in rules.DEFAULT_COLUMNS]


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
    assert len(errors) == 10  # 9 required columns + the TOP minimum
    assert rules.submit_errors([], columns, top_min=0) == ["Дор хаяж нэг эрсдэл бүртгэнэ үү"]


def test_publish_errors():
    assert rules.publish_errors(date(2099, 2, 1), date(2099, 1, 1), 0, []) == [
        "Дор хаяж нэг компани сонгоно уу",
        "Дуусах огноо эхлэх огнооноос өмнө байж болохгүй",
    ]
