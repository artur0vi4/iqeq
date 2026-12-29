from __future__ import annotations

from aiogram.types import InlineKeyboardMarkup, WebAppInfo
from aiogram.utils.keyboard import InlineKeyboardBuilder

CB_ABOUT = "about:{section}"


def main_menu_keyboard(miniapp_url: str | None) -> InlineKeyboardMarkup:
    """Главное меню бота: запуск Mini App + разделы «о приложении»."""
    builder = InlineKeyboardBuilder()
    rows = 0
    if miniapp_url:
        if miniapp_url.startswith("https://"):
            builder.button(text="🚀 Открыть IQEQ", web_app=WebAppInfo(url=miniapp_url))
        else:
            builder.button(text="🚀 Открыть IQEQ", url=miniapp_url)
        rows = 1
    builder.button(text="Как это работает", callback_data=CB_ABOUT.format(section="how"))
    builder.button(text="Кому подходит", callback_data=CB_ABOUT.format(section="who"))
    builder.button(text="Зачем IQ и EQ", callback_data=CB_ABOUT.format(section="why"))
    builder.button(text="🔒 Приватность", callback_data=CB_ABOUT.format(section="privacy"))
    builder.adjust(*([1] * rows + [2, 2]))
    return builder.as_markup()
