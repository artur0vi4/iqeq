from __future__ import annotations

from iqeq_api.db import normalize_database_url
from iqeq_api.telegram_webhook import webhook_secret_for


def test_normalize_database_url_postgres_to_psycopg() -> None:
    raw = "postgresql://user:pass@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require"
    assert (
        normalize_database_url(raw)
        == "postgresql+psycopg://user:pass@aws-0-eu-west-1.pooler.supabase.com:5432/postgres?sslmode=require"
    )
    assert normalize_database_url("postgres://u:p@host/db").startswith("postgresql+psycopg://")
    assert normalize_database_url("postgresql+asyncpg://u:p@host/db").startswith("postgresql+psycopg://")


def test_normalize_database_url_keeps_sqlite() -> None:
    assert normalize_database_url("sqlite+aiosqlite:///./iqeq.db") == "sqlite+aiosqlite:///./iqeq.db"


def test_webhook_secret_is_safe_and_stable() -> None:
    secret = webhook_secret_for("123456789:TEST_TOKEN_abcdefghijklmnopqrstuvwxyz")
    assert secret == webhook_secret_for("123456789:TEST_TOKEN_abcdefghijklmnopqrstuvwxyz")
    assert len(secret) == 48
    assert all(ch in "0123456789abcdef" for ch in secret)
