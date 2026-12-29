from __future__ import annotations

import asyncio
import html
import logging
from collections import Counter

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker

from .db import Feedback, User, utcnow

logger = logging.getLogger("iqeq_api.feedback")

CATEGORY_LABELS: dict[str, str] = {
    "idea": "Идея",
    "bug": "Проблема",
    "review": "Отзыв",
    "other": "Другое",
}

# Тематические правила: если в тексте встречается одно из слов — относим отзыв к теме.
THEME_RULES: tuple[tuple[str, tuple[str, ...]], ...] = (
    ("Фото в анкете", ("фото", "аватар", "картинк", "фотк", "селфи")),
    ("Лента и подбор", ("лент", "подбор", "фильтр", "совпад", "возраст", "сортиров")),
    ("Общение и контакты", ("чат", "сообщ", "напис", "контакт", "username", "ник", "переписк")),
    ("Дизайн и интерфейс", ("дизайн", "интерфейс", "кнопк", "цвет", "шрифт", "красив", "стиль", "вёрстк", "верстк")),
    (
        "Ошибки и баги",
        ("баг", "ошибк", "глюч", "не работает", "висит", "вылет", "тормоз", "лагает", "сломал", "не открыв"),
    ),
    ("Геолокация и расстояние", ("город", "адрес", "геолокац", "расстоян", "карт", "метро", "локац")),
    ("Тесты IQ и EQ", ("тест", "вопрос", "iq", "eq", "результат", "уровен")),
    ("Бесплатность и донат", ("бесплат", "плат", "донат", "подписк", "монет", "премиум", "цен", "кристалл")),
)


def detect_themes(text: str) -> list[str]:
    low = text.lower()
    return [theme for theme, words in THEME_RULES if any(word in low for word in words)]


def build_feedback_digest(items: list[Feedback], authors: dict[int, User | None] | None = None) -> str:
    """Собирает сводку отзывов для автора: категории, частые темы и последние сообщения."""
    authors = authors or {}
    total = len(items)
    by_category = Counter(item.category or "other" for item in items)
    theme_counts: Counter[str] = Counter()
    for item in items:
        for theme in detect_themes(item.text):
            theme_counts[theme] += 1

    lines: list[str] = [
        f"<b>Сводка отзывов IQEQ</b> — новых: {total}",
        "",
        "<b>По категориям:</b> "
        + ", ".join(f"{CATEGORY_LABELS.get(cat, cat)} — {count}" for cat, count in by_category.most_common()),
    ]

    if theme_counts:
        lines.append("")
        lines.append("<b>Частые темы:</b>")
        for index, (theme, count) in enumerate(theme_counts.most_common(6), start=1):
            lines.append(f"{index}. {html.escape(theme)} — {count}")

    lines.append("")
    lines.append("<b>Сообщения:</b>")
    show = sorted(items, key=lambda item: item.created_at, reverse=True)[:12]
    for item in show:
        author = authors.get(item.user_id)
        who = "—"
        if author is not None:
            name = author.display_name or "Пользователь"
            who = f"{name} (@{author.username})" if author.username else name
        label = CATEGORY_LABELS.get(item.category or "other", "Другое")
        text = item.text if len(item.text) <= 300 else item.text[:297] + "…"
        lines.append(f"— <b>[{label}]</b> {html.escape(who)}: {html.escape(text)}")

    if total > len(show):
        lines.append(f"…и ещё {total - len(show)} сообщений — смотри в таблице feedback.")
    return "\n".join(lines)


async def build_and_send_digest(
    sessionmaker: async_sessionmaker[AsyncSession],
    bot: Bot | None,
    admin_id: int | None,
) -> bool:
    """Отправляет автору сводку по новым (ещё не обработанным) отзывам. Возвращает True, если отправили."""
    if bot is None or admin_id is None:
        return False
    async with sessionmaker() as session:
        items = list(await session.scalars(select(Feedback).where(Feedback.digested_at.is_(None))))
        if not items:
            return False
        user_ids = {item.user_id for item in items}
        users = list(await session.scalars(select(User).where(User.id.in_(user_ids))))
        authors: dict[int, User | None] = {user.id: user for user in users}
        digest = build_feedback_digest(items, authors)
        try:
            await bot.send_message(admin_id, digest, parse_mode="HTML")
        except TelegramAPIError as exc:
            logger.warning("Не удалось отправить сводку отзывов: %s", exc)
            return False
        now = utcnow()
        for item in items:
            item.digested_at = now
        await session.commit()
        return True


async def digest_loop(
    sessionmaker: async_sessionmaker[AsyncSession],
    bot: Bot | None,
    admin_id: int | None,
    interval_hours: float,
) -> None:
    """Фоновая задача: раз в interval_hours присылает автору накопленную сводку отзывов."""
    interval = max(interval_hours, 0.05) * 3600
    try:
        await build_and_send_digest(sessionmaker, bot, admin_id)
    except Exception:  # noqa: BLE001
        logger.exception("Ошибка первичной сводки отзывов")
    while True:
        await asyncio.sleep(interval)
        try:
            await build_and_send_digest(sessionmaker, bot, admin_id)
        except asyncio.CancelledError:
            raise
        except Exception:  # noqa: BLE001
            logger.exception("Ошибка фоновой сводки отзывов")
