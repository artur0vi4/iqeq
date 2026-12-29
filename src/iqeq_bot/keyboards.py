from __future__ import annotations

from aiogram.types import InlineKeyboardMarkup, WebAppInfo
from aiogram.utils.keyboard import InlineKeyboardBuilder


def open_app_keyboard(miniapp_url: str | None) -> InlineKeyboardMarkup | None:
    """Кнопка запуска Mini App. Для http-URL (локальная разработка) — обычная ссылка."""
    if not miniapp_url:
        return None
    builder = InlineKeyboardBuilder()
    if miniapp_url.startswith("https://"):
        builder.button(text="🚀 Открыть IQEQ", web_app=WebAppInfo(url=miniapp_url))
    else:
        builder.button(text="🚀 Открыть IQEQ", url=miniapp_url)
    return builder.as_markup()
