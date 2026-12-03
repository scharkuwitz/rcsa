"""API tests against the seeded dev DB (the backend container migrates and seeds on start).

Cycles are created in year 2099 and every one of them is deleted afterwards, with its audit rows.
"""

import asyncio
import copy
import os
from contextlib import asynccontextmanager

import httpx
import pytest

from app import db, mn
from app.main import app

PASSWORD = os.environ.get("SEED_PASSWORD", "")
AUDITOR, MANAGER = "auditor1@max.test", "rm.max_impex@max.test"
INFO = {
    "year": 2099,
    "title": "pytest",
    "startDate": "2099-01-01",
    "dueDate": "2099-02-01",
    "topMin": 1,
    "note": None,
}


@pytest.fixture(scope="session", autouse=True)
async def cleanup():
    yield
    async with db.tx() as con:
        cycles = [r["id"] for r in await con.fetch("SELECT id FROM risk_cycles WHERE year = 2099")]
        ccs = [
            r["id"]
            for r in await con.fetch("SELECT id FROM cycle_companies WHERE cycle_id = ANY($1)", cycles)
        ]
        items = [
            r["id"]
            for r in await con.fetch("SELECT id FROM risk_items WHERE cycle_company_id = ANY($1)", ccs)
        ]
        await con.execute("DELETE FROM audit_logs WHERE entity_id = ANY($1)", cycles + ccs + items)
        await con.execute("DELETE FROM risk_cycles WHERE id = ANY($1)", cycles)
    await db.close_pool()


def client() -> httpx.AsyncClient:
    return httpx.AsyncClient(transport=httpx.ASGITransport(app=app), base_url="http://test")


@asynccontextmanager
async def login(email: str):
    async with client() as c:
        res = await c.post("/api/auth/login", json={"email": email, "password": PASSWORD})
        assert res.status_code == 200, res.text
        yield c


async def published_register(auditor: httpx.AsyncClient, manager_company: str) -> str:
    cycle_id = (await auditor.post("/api/cycles", json=INFO)).json()["id"]
    cycle = (await auditor.get(f"/api/cycles/{cycle_id}")).json()["cycle"]
    res = await auditor.put(
        f"/api/cycles/{cycle_id}/companies",
        json={"companyIds": [manager_company], "revision": cycle["companiesRevision"]},
    )
    assert res.status_code == 200, res.text
    res = await auditor.post(
        f"/api/cycles/{cycle_id}/publish", json={"revision": res.json()["cycle"]["revision"]}
    )
    assert res.status_code == 200, res.text
    return res.json()["cycle"]["companies"][0]["id"]


async def test_login_errors_and_session():
    async with client() as c:
        assert (await c.get("/api/me")).status_code == 401
        bad = await c.post("/api/auth/login", json={"email": AUDITOR, "password": "nope"})
        unknown = await c.post("/api/auth/login", json={"email": "nobody@max.test", "password": "nope"})
        assert bad.status_code == unknown.status_code == 401
        assert bad.json() == unknown.json()
        assert (await c.post("/api/auth/login", json={"email": "a b@x", "password": "x"})).status_code == 400
        assert (
            await c.post("/api/auth/login", data={"email": AUDITOR, "password": PASSWORD})
        ).status_code == 400
        foreign = await c.post(
            "/api/auth/login",
            json={"email": AUDITOR, "password": PASSWORD},
            headers={"origin": "https://evil.example"},
        )
        assert foreign.status_code == 403
        ok = await c.post("/api/auth/login", json={"email": AUDITOR, "password": PASSWORD})
        assert ok.status_code == 200
        assert "httponly" in ok.headers["set-cookie"].lower()
        me = await c.get("/api/me")
        assert me.json()["user"]["role"] == "group_auditor"
        assert me.headers["cache-control"] == "private, no-store"
        await c.post("/api/auth/logout")
        assert (await c.get("/api/me")).status_code == 401


async def test_failed_logins_are_throttled():
    email = f"throttle-{os.getpid()}@max.test"
    async with client() as c:
        for _ in range(10):
            assert (
                await c.post("/api/auth/login", json={"email": email, "password": "x"})
            ).status_code == 401
        res = await c.post("/api/auth/login", json={"email": email, "password": "x"})
        assert res.status_code == 429
        assert int(res.headers["retry-after"]) > 0


async def test_roles_are_enforced():
    async with login(MANAGER) as m:
        assert (await m.get("/api/cycles")).status_code == 403
        assert (await m.post("/api/cycles/x/publish")).status_code == 403
    async with login(AUDITOR) as a:
        assert len((await a.get("/api/auditor/companies")).json()["companies"]) == 17
        assert (await a.get("/api/cycles/bad%00id")).status_code == 404


async def test_cycle_setup_and_freeze():
    async with login(AUDITOR) as a:
        res = await a.post("/api/cycles", json={**INFO, "dueDate": "2098-01-01"})
        assert res.status_code == 400
        cycle_id = (await a.post("/api/cycles", json=INFO)).json()["id"]
        cycle = (await a.get(f"/api/cycles/{cycle_id}")).json()["cycle"]
        assert cycle["status"] == "draft" and len(cycle["companies"]) == 17 and len(cycle["columns"]) == 22

        stale = await a.patch(f"/api/cycles/{cycle_id}", json={"revision": "old", "title": "x"})
        assert stale.status_code == 409
        res = await a.patch(
            f"/api/cycles/{cycle_id}", json={"revision": cycle["infoRevision"], "title": "pytest 2"}
        )
        assert res.json()["cycle"]["title"] == "pytest 2"

        res = await a.put(
            f"/api/cycles/{cycle_id}/companies",
            json={"companyIds": [], "revision": cycle["companiesRevision"]},
        )
        cycle = res.json()["cycle"]
        res = await a.post(f"/api/cycles/{cycle_id}/publish", json={"revision": cycle["revision"]})
        assert res.status_code == 400 and res.json()["details"] == ["Дор хаяж нэг компани сонгоно уу"]

        company = (await a.get("/api/auditor/companies")).json()["companies"][0]["id"]
        cycle = (
            await a.put(
                f"/api/cycles/{cycle_id}/companies",
                json={"companyIds": [company], "revision": cycle["companiesRevision"]},
            )
        ).json()["cycle"]
        res = await a.post(f"/api/cycles/{cycle_id}/publish", json={"revision": cycle["revision"]})
        assert res.status_code == 200
        cycle = res.json()["cycle"]
        assert cycle["status"] == "open" and cycle["companies"][0]["status"] == "open"

        frozen = await a.put(
            f"/api/cycles/{cycle_id}/columns", json={"columns": [], "revision": cycle["columnsRevision"]}
        )
        assert frozen.status_code in (400, 409)
        res = await a.patch(f"/api/cycles/{cycle_id}", json={"revision": cycle["infoRevision"], "year": 2098})
        assert res.status_code == 409
        assert (await a.delete(f"/api/cycles/{cycle_id}")).status_code == 409
        assert (await a.post(f"/api/cycles/{cycle_id}/close")).status_code == 200


async def test_register_flow():
    async with login(MANAGER) as m, login(AUDITOR) as a:
        company = (await m.get("/api/me")).json()["user"]["companyId"]
        cc = await published_register(a, company)
        reg = (await m.get(f"/api/cycle-companies/{cc}")).json()["register"]
        assert reg["status"] == "open" and reg["writable"]

        created = await m.post(f"/api/cycle-companies/{cc}/items", json={})
        assert created.status_code == 201 and created.json()["status"] == "in_progress"
        item = created.json()["item"]

        not_ready = await m.post(f"/api/cycle-companies/{cc}/submit")
        assert not_ready.status_code == 400 and len(not_ready.json()["details"]) == 7

        ref = reg["ref"]
        fields = {
            "dept": "Санхүү",
            "typeId": ref["riskTypes"][0]["id"],
            "risk": "R",
            "cause": "C",
            "likelihood": 3,
            "impact": 4,
            "responseTypeId": next(r["id"] for r in ref["responseTypes"] if r["code"] == "accept"),
            "action": "A",
            "owner": "O",
            "isTop": True,
            "needAction": "no",
            "scope": "tactical",
            "monitorDate": "2099-12-01",
        }
        res = await m.patch(f"/api/items/{item['id']}", json={**fields, "updatedAt": item["updatedAt"]})
        assert res.status_code == 200, res.text
        saved = res.json()["item"]
        assert (saved["level"], saved["rank"], saved["grade"]) == (12, 18, "H")
        assert (saved["scope"], saved["monitorDate"]) == ("tactical", "2099-12-01")

        # An H risk needs a plan: a due date, "Тийм", and no acceptance (methodology 2.4.1).
        plan = (await m.post(f"/api/cycle-companies/{cc}/submit")).json()["details"]
        assert plan == [
            '№1: "Дуусгах хугацаа" бөглөөгүй байна',
            "№1: M7–C25 эрсдэлд арга хэмжээ заавал",
            "№1: M7–C25 эрсдэлийг хүлээн зөвшөөрөх боломжгүй",
        ]
        assert (
            await m.patch(f"/api/items/{item['id']}", json={"scope": "x", "updatedAt": saved["updatedAt"]})
        ).status_code == 400
        res = await m.patch(
            f"/api/items/{item['id']}",
            json={
                "needAction": "yes",
                "responseTypeId": ref["responseTypes"][0]["id"],
                "dueDate": "2099-12-31",
                "updatedAt": saved["updatedAt"],
            },
        )
        assert res.status_code == 200, res.text
        item, saved = saved, res.json()["item"]

        stale = await m.patch(f"/api/items/{item['id']}", json={"owner": "X", "updatedAt": item["updatedAt"]})
        assert stale.status_code == 409
        assert (
            await m.patch(
                f"/api/items/{item['id']}",
                json={"customValues": {"custom_none": 1}, "updatedAt": saved["updatedAt"]},
            )
        ).status_code == 400
        assert (
            await a.patch(f"/api/items/{item['id']}", json={"updatedAt": saved["updatedAt"]})
        ).status_code == 403

        sent = await m.post(f"/api/cycle-companies/{cc}/submit")
        assert sent.status_code == 200 and sent.json()["register"]["status"] == "sent"
        assert (await m.post(f"/api/cycle-companies/{cc}/items", json={})).status_code == 409
        assert (await a.get(f"/api/cycle-companies/{cc}")).json()["register"]["writable"] is False


async def test_dashboard_and_reference():
    async with login(MANAGER) as m, login(AUDITOR) as a:
        company = (await m.get("/api/me")).json()["user"]["companyId"]
        cc = await published_register(a, company)
        reg = (await m.get(f"/api/cycle-companies/{cc}")).json()["register"]
        item = (await m.post(f"/api/cycle-companies/{cc}/items", json={})).json()["item"]
        res = await m.patch(
            f"/api/items/{item['id']}",
            json={"likelihood": 5, "impact": 5, "isTop": True, "updatedAt": item["updatedAt"]},
        )
        assert res.status_code == 200, res.text
        cycle_id = reg["cycle"]["id"]

        assert (await m.get(f"/api/cycles/{cycle_id}/dashboard")).status_code == 403
        assert (await a.get("/api/cycles/nope/dashboard")).status_code == 404
        dash = (await a.get(f"/api/cycles/{cycle_id}/dashboard")).json()
        assert dash["cycle"]["id"] == cycle_id and len(dash["today"]) == 10
        assert [(r["id"], r["status"]) for r in dash["registers"]] == [(cc, "in_progress")]
        assert dash["registers"][0]["lastItemAt"] is not None
        (row,) = dash["items"]
        assert (row["registerId"], row["level"], row["grade"], row["isTop"]) == (cc, 25, "C", True)
        assert len(dash["ref"]["matrixCells"]) == 25

        listed = next(c for c in (await a.get("/api/cycles")).json()["cycles"] if c["id"] == cycle_id)
        assert listed["itemsByGrade"] == {"C": 1}

        ref = (await m.get("/api/reference")).json()["reference"]
        assert ref["version"] and len(ref["riskTypes"]) == 14 and len(ref["matrixCells"]) == 25


def edit_body(ref: dict) -> dict:
    """GET /api/reference in the shape PUT /api/reference takes (a deep copy)."""
    ref = copy.deepcopy(ref)
    pick = lambda rows, keys: [{k: r[k] for k in keys} for r in rows]  # noqa: E731
    return {
        "baseVersion": ref["id"],
        "methodology": ref["methodology"],
        "terms": ref["terms"],
        "riskTypes": pick(ref["riskTypes"], ("code", "label", "description")),
        "scales": pick(ref["scales"], ("kind", "score", "label", "description", "frequency")),
        "grades": pick(ref["grades"], ("code", "label", "description")),
        "responseTypes": pick(ref["responseTypes"], ("code", "label", "description")),
        "matrixCells": ref["matrixCells"],
    }


async def test_reference_edit_makes_a_new_version():
    async with login(MANAGER) as m, login(AUDITOR) as a:
        ref = (await a.get("/api/reference")).json()["reference"]
        assert "typeUsage" in ref and ref["methodology"]["goal"] and ref["terms"]
        assert "typeUsage" not in (await m.get("/api/reference")).json()["reference"]
        company = (await m.get("/api/me")).json()["user"]["companyId"]
        cc = await published_register(a, company)
        published = (await m.get(f"/api/cycle-companies/{cc}")).json()["register"]["cycle"]["id"]
        draft = (await a.post("/api/cycles", json=INFO)).json()["id"]
        seen = (await a.get(f"/api/cycles/{draft}")).json()["cycle"]["revision"]

        body = edit_body(ref)
        assert (await m.put("/api/reference", json=body)).status_code == 403
        bad = edit_body(ref)
        bad["riskTypes"][0]["label"] = ""
        bad["matrixCells"][0]["rank"] = bad["matrixCells"][1]["rank"]
        res = await a.put("/api/reference", json=bad)
        assert res.status_code == 400
        assert res.json()["details"] == ["Эрсдэлийн төрлийн нэр хоосон байна", mn.reference.bad_ranks]

        body["riskTypes"][0]["label"] += " (pytest)"
        body["riskTypes"].insert(-1, {"code": None, "label": "pytest төрөл", "description": ""})
        body["terms"].append({"term": "pytest", "definition": "Тест"})
        try:
            res = await a.put("/api/reference", json=body)
            assert res.status_code == 200, res.text
            new = res.json()["reference"]
            assert new["id"] != ref["id"] and new["version"] != ref["version"]
            assert new["riskTypes"][0]["label"].endswith("(pytest)")
            assert new["riskTypes"][-2]["code"].startswith("custom_") and new["terms"][-1]["term"] == "pytest"
            assert (await a.get("/api/reference")).json()["reference"]["id"] == new["id"]
            cycle = lambda cid: a.get(f"/api/cycles/{cid}")  # noqa: E731
            assert (await cycle(draft)).json()["cycle"]["refVersion"]["id"] == new["id"]
            assert (await cycle(published)).json()["cycle"]["refVersion"]["id"] == ref["id"]
            # A publish confirmed against the old reference is stale.
            stale_publish = await a.post(f"/api/cycles/{draft}/publish", json={"revision": seen})
            assert stale_publish.status_code == 409
            assert (await a.put("/api/reference", json=body)).status_code == 409  # stale base version
        finally:
            async with db.tx() as con:  # put the dev DB's current version back
                cur = await con.fetchval("SELECT id FROM ref_versions WHERE is_current")
                if cur != ref["id"]:
                    await con.execute(
                        "UPDATE risk_cycles SET ref_version_id = $1 WHERE ref_version_id = $2", ref["id"], cur
                    )
                    await con.execute("UPDATE ref_versions SET is_current = false WHERE id = $1", cur)
                    await con.execute("UPDATE ref_versions SET is_current = true WHERE id = $1", ref["id"])
                    await con.execute("DELETE FROM audit_logs WHERE entity_id = $1", cur)
                    await con.execute("DELETE FROM ref_versions WHERE id = $1", cur)


async def test_other_company_cannot_read():
    async with login(MANAGER) as m, login(AUDITOR) as a, login("rm.suu@max.test") as other:
        company = (await m.get("/api/me")).json()["user"]["companyId"]
        cc = await published_register(a, company)
        assert (await other.get(f"/api/cycle-companies/{cc}")).status_code == 403
        assert all(r["id"] != cc for r in (await other.get("/api/cycle-companies")).json()["registers"])


async def test_concurrent_item_creates_get_distinct_numbers():
    async with login(MANAGER) as m, login(AUDITOR) as a:
        company = (await m.get("/api/me")).json()["user"]["companyId"]
        cc = await published_register(a, company)
        results = await asyncio.gather(
            *(m.post(f"/api/cycle-companies/{cc}/items", json={}) for _ in range(5))
        )
        assert sorted(r.json()["item"]["seq"] for r in results) == [1, 2, 3, 4, 5]
