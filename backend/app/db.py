"""One asyncpg pool for the process. A connection runs one query at a time: await them in order."""

import json
import secrets
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from datetime import UTC, date, datetime, timedelta, timezone

import asyncpg

from . import config

_pool: asyncpg.Pool | None = None


async def _init(con: asyncpg.Connection) -> None:
    await con.set_type_codec("jsonb", encoder=json.dumps, decoder=json.loads, schema="pg_catalog")


async def open_pool() -> asyncpg.Pool:
    global _pool
    if _pool is None:
        _pool = await asyncpg.create_pool(config.DATABASE_URL, min_size=1, max_size=10, init=_init)
    return _pool


async def close_pool() -> None:
    global _pool
    if _pool is not None:
        await _pool.close()
        _pool = None


@asynccontextmanager
async def connect() -> AsyncIterator[asyncpg.Connection]:
    pool = await open_pool()
    async with pool.acquire() as con:
        yield con


@asynccontextmanager
async def tx(isolation: str = "read_committed") -> AsyncIterator[asyncpg.Connection]:
    async with connect() as con, con.transaction(isolation=isolation):
        yield con


def new_id() -> str:
    """A cuid-shaped id (the existing rows use cuids)."""
    return "c" + secrets.token_hex(12)


def now() -> datetime:
    """UTC now, naive and cut to milliseconds, as the TIMESTAMP(3) columns store it."""
    t = datetime.now(UTC).replace(tzinfo=None)
    return t.replace(microsecond=t.microsecond // 1000 * 1000)


def iso(t: datetime | None) -> str | None:
    if t is None:
        return None
    return t.strftime("%Y-%m-%dT%H:%M:%S.") + f"{t.microsecond // 1000:03d}Z"


def day(d: date | None) -> str | None:
    return d.isoformat() if d else None


_UB = timezone(timedelta(hours=8))  # Asia/Ulaanbaatar, no DST


def ulaanbaatar_today() -> str:
    return datetime.now(_UB).date().isoformat()
