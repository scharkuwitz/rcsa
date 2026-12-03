"""FastAPI app. Every route lives under /api (Caddy forwards /api/* here without stripping it)."""

from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from . import auth, cycles, dashboard, db, reference, registers
from .http import (
    NO_STORE,
    HttpError,
    User,
    current_user,
    http_error_handler,
    unhandled_handler,
    validation_handler,
)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    yield
    await db.close_pool()


app = FastAPI(title="RCSA API", lifespan=lifespan, docs_url="/api/docs", openapi_url="/api/openapi.json")
app.add_exception_handler(HttpError, http_error_handler)
app.add_exception_handler(RequestValidationError, validation_handler)
app.add_exception_handler(Exception, unhandled_handler)
for module in (auth, cycles, registers, dashboard, reference):
    app.include_router(module.router)


@app.middleware("http")
async def no_store(request: Request, call_next):
    """Every response depends on the session cookie: never cache it."""
    response = await call_next(request)
    response.headers["Cache-Control"] = NO_STORE
    return response


@app.get("/api/health")
async def health():
    try:
        async with db.connect() as con:
            await con.fetchval("SELECT 1")
        ok = True
    except Exception:
        ok = False
    return JSONResponse({"ok": True, "db": ok}, status_code=200 if ok else 503)


@app.get("/api/lookups")
async def lookups(_: User = Depends(current_user)):
    """Status labels, descriptions and icons by kind and code."""
    async with db.connect() as con:
        rows = await con.fetch(
            'SELECT kind, code, label, description, icon, color FROM lookups ORDER BY "order"'
        )
    out: dict[str, dict] = {}
    for r in rows:
        out.setdefault(r["kind"], {})[r["code"]] = {
            k: r[k] for k in ("code", "label", "description", "icon", "color")
        }
    return {"lookups": out}
