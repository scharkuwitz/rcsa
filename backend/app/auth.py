"""Login, logout, me, and a small per-email throttle for failed logins."""

import asyncio
import re
import time

import bcrypt
from fastapi import APIRouter, Depends, Request
from fastapi.responses import JSONResponse

from . import config, db, mn
from .http import (
    NO_STORE,
    USER_SQL,
    User,
    current_user,
    error_body,
    same_origin,
    same_origin_json,
    sign_session,
    to_user,
)

router = APIRouter(prefix="/api")

# Compared against when the email is unknown, so a miss costs the same as a wrong password.
_DUMMY_HASH = bcrypt.hashpw(b"not-a-real-password", bcrypt.gensalt(10))
_EMAIL = re.compile(r"^[^\s\0@]+@[^\s\0@]+$")

# Failed attempts per email: 10 per 15 minutes, per process.
MAX_FAILS, WINDOW = 10, 15 * 60
_fails: dict[str, list[float]] = {}


def _recent(email: str) -> list[float]:
    cutoff = time.monotonic() - WINDOW
    fails = [t for t in _fails.get(email, []) if t > cutoff]
    if fails:
        _fails[email] = fails
    else:
        _fails.pop(email, None)
    return fails


def _fail(status: int, error: str, message: str, headers: dict | None = None) -> JSONResponse:
    return JSONResponse(
        error_body(status, error, message),
        status_code=status,
        headers={"Cache-Control": NO_STORE, **(headers or {})},
    )


def _check_password(password: str, hashed: str | None) -> bool:
    if hashed is None:
        bcrypt.checkpw(password.encode(), _DUMMY_HASH)
        return False
    try:
        return bcrypt.checkpw(password.encode(), hashed.encode())
    except ValueError:
        return False


@router.post("/auth/login", dependencies=[Depends(same_origin_json)])
async def login(request: Request):
    try:
        body = await request.json()
    except ValueError:
        body = None
    email = body.get("email") if isinstance(body, dict) else None
    password = body.get("password") if isinstance(body, dict) else None
    if (
        not isinstance(email, str)
        or not isinstance(password, str)
        or len(email) > 254
        or not _EMAIL.match(email)
        or not password
        or len(password.encode()) > 72  # bcrypt ignores the rest: refuse rather than truncate
    ):
        return _fail(400, "Invalid input", mn.LOGIN_INVALID_INPUT)

    email = email.strip().lower()
    fails = _recent(email)
    if len(fails) >= MAX_FAILS:
        retry = max(1, int(fails[0] + WINDOW - time.monotonic()))
        return _fail(429, "Too many attempts", mn.LOGIN_TOO_MANY, {"Retry-After": str(retry)})

    async with db.connect() as con:
        row = await con.fetchrow(USER_SQL + " WHERE u.email = $1", email)
    ok = await asyncio.to_thread(_check_password, password, row["password_hash"] if row else None)
    if not row or not row["is_active"] or not ok:
        _fails.setdefault(email, []).append(time.monotonic())
        return _fail(401, "Invalid credentials", mn.LOGIN_INVALID_CREDENTIALS)

    user = to_user(row)
    res = JSONResponse(
        {"user": user.json(), "redirectTo": "/auditor" if user.role == "group_auditor" else "/company"},
        headers={"Cache-Control": NO_STORE},
    )
    res.set_cookie(
        config.SESSION_COOKIE,
        sign_session(user),
        max_age=config.SESSION_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        secure=config.COOKIE_SECURE,
        path="/",
    )
    return res


@router.post("/auth/logout", dependencies=[Depends(same_origin)])
async def logout():
    res = JSONResponse({"ok": True}, headers={"Cache-Control": NO_STORE})
    res.delete_cookie(
        config.SESSION_COOKIE, path="/", httponly=True, samesite="lax", secure=config.COOKIE_SECURE
    )
    return res


@router.get("/me")
async def me(user: User = Depends(current_user)):
    return {"user": user.json()}
