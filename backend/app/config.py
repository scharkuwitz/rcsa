"""Settings from the environment (a repo-root or backend `.env` is read in development)."""

import os
from pathlib import Path

from dotenv import load_dotenv

for env in (Path(__file__).resolve().parents[1] / ".env", Path(__file__).resolve().parents[2] / ".env"):
    if env.exists():
        load_dotenv(env, override=False)


def _db_url() -> str:
    url = os.environ.get("DATABASE_URL", "")
    # asyncpg does not understand Prisma's `?schema=public`.
    return url.split("?")[0]


DATABASE_URL = _db_url()
JWT_SECRET = os.environ.get("JWT_SECRET", "")
PUBLIC_ORIGIN = os.environ.get("PUBLIC_ORIGIN", "").rstrip("/")
COOKIE_SECURE = os.environ.get("COOKIE_SECURE", "0") == "1"
SESSION_COOKIE = "rcsa_session"
SESSION_TTL_SECONDS = 8 * 60 * 60


def jwt_secret() -> str:
    if len(JWT_SECRET) < 32 or JWT_SECRET.startswith("change-me"):
        raise RuntimeError("JWT_SECRET must be a random string of at least 32 characters")
    return JWT_SECRET
