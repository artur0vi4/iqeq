from __future__ import annotations

from datetime import UTC, datetime

from sqlalchemy import JSON, Boolean, DateTime, Float, ForeignKey, Integer, String, Text
from sqlalchemy.ext.asyncio import AsyncEngine, AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase, Mapped, mapped_column


def normalize_database_url(url: str) -> str:
    """Приводит строку подключения (в т.ч. из панели Supabase) к формату SQLAlchemy + psycopg.

    Драйвер psycopg выбран вместо asyncpg: он без проблем работает через Supavisor pooler Supabase.
    """
    if url.startswith("postgres://") or url.startswith("postgresql://"):
        return "postgresql+psycopg://" + url.split("://", 1)[1]
    if url.startswith("postgresql+asyncpg://"):
        return "postgresql+psycopg://" + url.split("://", 1)[1]
    return url


def utcnow() -> datetime:
    return datetime.now(UTC)


class Base(DeclarativeBase):
    pass


class User(Base):
    __tablename__ = "users"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=False)  # Telegram user id
    username: Mapped[str | None] = mapped_column(String(64), nullable=True)
    display_name: Mapped[str] = mapped_column(String(64), default="")
    age: Mapped[int | None] = mapped_column(Integer, nullable=True)
    city: Mapped[str | None] = mapped_column(String(80), nullable=True)
    gender: Mapped[str | None] = mapped_column(String(16), nullable=True)  # male | female
    looking_for: Mapped[str] = mapped_column(String(16), default="any")  # male | female | any
    goals: Mapped[list[str]] = mapped_column(JSON, default=list)
    interests: Mapped[list[str]] = mapped_column(JSON, default=list)
    bio: Mapped[str] = mapped_column(Text, default="")

    iq_level: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 1..3
    eq_level: Mapped[int | None] = mapped_column(Integer, nullable=True)  # 1..3
    iq_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    eq_score: Mapped[int | None] = mapped_column(Integer, nullable=True)
    iq_verified: Mapped[bool] = mapped_column(Boolean, default=False)
    eq_verified: Mapped[bool] = mapped_column(Boolean, default=False)

    # Координаты хранятся округлёнными (~1 км), наружу никогда не отдаются —
    # только приблизительное расстояние до других пользователей.
    lat: Mapped[float | None] = mapped_column(Float, nullable=True)
    lon: Mapped[float | None] = mapped_column(Float, nullable=True)
    # Анонимность: если True — расстояние с этим пользователем не показывается ни ему, ни другим.
    hide_distance: Mapped[bool] = mapped_column(Boolean, default=False)

    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow, onupdate=utcnow)


class Decision(Base):
    """Решение пользователя по анкете: like или pass."""

    __tablename__ = "decisions"

    from_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    to_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), primary_key=True)
    kind: Mapped[str] = mapped_column(String(8))  # like | pass
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


class Feedback(Base):
    """Предложение/отзыв от пользователя автору приложения."""

    __tablename__ = "feedback"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    category: Mapped[str] = mapped_column(String(16), default="other")  # idea | bug | review | other
    text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)
    digested_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), nullable=True)


class Photo(Base):
    """Фото анкеты: файл лежит в uploads/, наружу отдаётся только по подписанной ссылке."""

    __tablename__ = "photos"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    user_id: Mapped[int] = mapped_column(ForeignKey("users.id", ondelete="CASCADE"), index=True)
    filename: Mapped[str] = mapped_column(String(120))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=utcnow)


def create_engine_and_session(
    database_url: str,
) -> tuple[AsyncEngine, async_sessionmaker[AsyncSession]]:
    engine = create_async_engine(database_url)
    sessionmaker = async_sessionmaker(engine, expire_on_commit=False)
    return engine, sessionmaker


async def init_db(engine: AsyncEngine) -> None:
    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
        await conn.run_sync(_migrate_columns)


def _migrate_columns(sync_conn) -> None:
    """Простые миграции для уже существующих таблиц (без Alembic)."""
    from sqlalchemy import inspect as sa_inspect

    inspector = sa_inspect(sync_conn)
    tables = set(inspector.get_table_names())
    is_sqlite = sync_conn.dialect.name == "sqlite"
    if "users" in tables:
        columns = {col["name"] for col in inspector.get_columns("users")}
        if "hide_distance" not in columns:
            default = "0" if is_sqlite else "FALSE"
            sync_conn.exec_driver_sql(f"ALTER TABLE users ADD COLUMN hide_distance BOOLEAN NOT NULL DEFAULT {default}")
    if "feedback" in tables:
        columns = {col["name"] for col in inspector.get_columns("feedback")}
        if "category" not in columns:
            sync_conn.exec_driver_sql("ALTER TABLE feedback ADD COLUMN category VARCHAR(16) NOT NULL DEFAULT 'other'")
        if "digested_at" not in columns:
            ts_type = "TIMESTAMP" if is_sqlite else "TIMESTAMP WITH TIME ZONE"
            sync_conn.exec_driver_sql(f"ALTER TABLE feedback ADD COLUMN digested_at {ts_type}")
