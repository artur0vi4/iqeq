from __future__ import annotations

import hashlib

from aiogram import Dispatcher
from aiogram.types import BotCommand

from iqeq_bot.config import BotSettings
from iqeq_bot.handlers import create_router as create_bot_router

from .config import ApiSettings

COMMANDS = [
    BotCommand(command="start", description="Открыть IQEQ"),
    BotCommand(command="help", description="Как это работает"),
]


def webhook_secret_for(bot_token: str) -> str:
    # Telegram разрешает в secret_token только A-Za-z0-9_-, hex подходит.
    return hashlib.sha256(bot_token.encode()).hexdigest()[:48]


def create_dispatcher(settings: ApiSettings) -> Dispatcher:
    """Роутер бота для режима единого сервиса (бот через webhook внутри FastAPI)."""
    bot_settings = BotSettings(
        bot_token=settings.bot_token,
        miniapp_url=settings.public_url,
        _env_file=None,
    )
    dp = Dispatcher()
    dp.include_router(create_bot_router(bot_settings))
    return dp
