"""Ручной запуск сводки отзывов автору.

Запуск из корня проекта:
    .\\.venv\\Scripts\\python.exe scripts\\feedback_digest.py

Собирает все ещё не обработанные сообщения из таблицы feedback, присылает автору
сводку в Telegram и помечает их обработанными. В обычной работе то же самое
делает фоновая задача в API раз в FEEDBACK_DIGEST_HOURS часов (по умолчанию 24).
"""

from __future__ import annotations

import asyncio
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "src"))

from aiogram import Bot
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from iqeq_api.config import load_api_settings
from iqeq_api.db import normalize_database_url
from iqeq_api.feedback_digest import build_and_send_digest


async def main() -> None:
    settings = load_api_settings()
    engine = create_async_engine(normalize_database_url(settings.database_url))
    sessionmaker = async_sessionmaker(engine, expire_on_commit=False)
    bot = Bot(
        token=settings.bot_token.get_secret_value(),
        default=DefaultBotProperties(parse_mode=ParseMode.HTML),
    )
    try:
        sent = await build_and_send_digest(sessionmaker, bot, settings.admin_id)
        print("Сводка отправлена." if sent else "Новых отзывов нет.")
    finally:
        await bot.session.close()
        await engine.dispose()


if __name__ == "__main__":
    asyncio.run(main())
