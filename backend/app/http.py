"""Errors, session cookie, current user and the CSRF guard shared by every route."""

import re
import time
from dataclasses import asdict, dataclass
from typing import Literal

import jwt
from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from . import config, db, mn

RoleCode = Literal["group_auditor", "risk_manager"]
NO_STORE = "private, no-store"


class HttpError(Exception):
    """`message` is the English reason; `user_message` and `details` (Mongolian) reach the user."""

    def __init__(self, status: int, message: str, user_message: str | None = None, details=None):
        super().__init__(message)
        self.status = status
        self.message = message
        self.user_message = user_message
        self.details = details or []


def error_body(status: int, error: str, message: str | None = None, details=None) -> dict:
    body = {"error": error, "message": message or mn.ERRORS.get(status, mn.ERRORS[500])}
    if details:
        body["details"] = list(details)
    return body


async def http_error_handler(_req: Request, e: HttpError) -> JSONResponse:
    return JSONResponse(
        error_body(e.status, e.message, e.user_message, e.details[:50]),
        status_code=e.status,
        headers={"Cache-Control": NO_STORE},
    )


async def validation_handler(_req: Request, e: RequestValidationError) -> JSONResponse:
    details = []
    for err in e.errors()[:20]:
        loc = ".".join(str(p) for p in err["loc"] if p != "body")
        details.append(f"{loc}: {err['msg']}" if loc else err["msg"])
    return JSONResponse(
        error_body(400, "Invalid input", None, details), status_code=400, headers={"Cache-Control": NO_STORE}
    )


async def unhandled_handler(_req: Request, e: Exception) -> JSONResponse:
    import logging

    logging.getLogger("rcsa").exception("Unhandled error", exc_info=e)
    return JSONResponse(
        error_body(500, "Internal error"), status_code=500, headers={"Cache-Control": NO_STORE}
    )


_ID = re.compile(r"^[\w-]{1,64}$")


def parse_id(value: str) -> str:
    """Ids are cuids; anything else can never match and must not reach SQL."""
    if not _ID.match(value):
        raise HttpError(404, "Not found")
    return value


# ---------- session ----------


@dataclass
class User:
    id: str
    email: str
    fullName: str  # noqa: N815 - JSON field name
    role: RoleCode
    companyId: str | None  # noqa: N815

    def json(self) -> dict:
        return asdict(self)


def sign_session(user: User) -> str:
    now = int(time.time())
    claims = {"sub": user.id, "role": user.role, "companyId": user.companyId, "iat": now}
    claims["exp"] = now + config.SESSION_TTL_SECONDS
    return jwt.encode(claims, config.jwt_secret(), algorithm="HS256")


def verify_session(token: str | None) -> str | None:
    """The user id of a valid token, or None."""
    if not token:
        return None
    try:
        claims = jwt.decode(token, config.jwt_secret(), algorithms=["HS256"])
    except jwt.PyJWTError:
        return None
    sub = claims.get("sub")
    return sub if isinstance(sub, str) else None


USER_SQL = """
    SELECT u.id, u.email, u.full_name, u.company_id, u.is_active, u.password_hash, r.code AS role
    FROM users u JOIN roles r ON r.id = u.role_id
"""


def to_user(row) -> User:
    return User(row["id"], row["email"], row["full_name"], row["role"], row["company_id"])


async def current_user(request: Request) -> User:
    """The signed-in user, reloaded from the DB on every request (deactivation applies at once)."""
    user_id = verify_session(request.cookies.get(config.SESSION_COOKIE))
    if user_id:
        async with db.connect() as con:
            row = await con.fetchrow(USER_SQL + " WHERE u.id = $1", user_id)
        if row and row["is_active"]:
            return to_user(row)
    raise HttpError(401, "Unauthorized")


def role(*roles: RoleCode, write: Literal["json", "plain"] | None = None):
    """The signed-in user of one of `roles` (401/403). Writes also pass the CSRF guard, after the
    role check: a JSON body for "json", just the same-origin check for "plain" (no body)."""

    async def dep(request: Request) -> User:
        user = await current_user(request)
        if user.role not in roles:
            raise HttpError(403, "Forbidden")
        if write == "json":
            await same_origin_json(request)
        elif write == "plain":
            assert_same_origin(request)
        return user

    return dep


auditor = role("group_auditor")
auditor_json = role("group_auditor", write="json")
auditor_write = role("group_auditor", write="plain")
manager = role("risk_manager")
manager_json = role("risk_manager", write="json")
manager_write = role("risk_manager", write="plain")


def assert_same_origin(request: Request) -> None:
    """CSRF guard for cookie-authenticated writes: a browser-sent Origin must be our own."""
    origin = request.headers.get("origin")
    if not origin:
        return
    if config.PUBLIC_ORIGIN:
        ok = origin == config.PUBLIC_ORIGIN
    else:
        host = request.headers.get("host", "")
        ok = re.sub(r"^https?://", "", origin) == host
    if not ok:
        raise HttpError(403, "Cross-origin request")


async def same_origin_json(request: Request) -> None:
    """Writes with a body: JSON only (a cross-site form cannot send it) and same origin."""
    if not request.headers.get("content-type", "").lower().startswith("application/json"):
        raise HttpError(400, "Content-Type must be application/json")
    assert_same_origin(request)


async def same_origin(request: Request) -> None:
    assert_same_origin(request)
