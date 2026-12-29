from __future__ import annotations

from urllib.parse import quote

from aiogram.types import InlineKeyboardMarkup, WebAppInfo
from aiogram.utils.keyboard import InlineKeyboardBuilder

CB_ABOUT = "about:{section}"

BOT_LINK = "https://t.me/iqeqmarkbot"
SHARE_TEXT = "IQ&EQ — знакомства по уму и эмпатии. Полностью бесплатно, без случайных чатов. Попробуй 👇"
SHARE_URL = f"https://t.me/share/url?url={quote(BOT_LINK, safe='')}&text={quote(SHARE_TEXT, safe='')}"


def main_menu_keyboard(miniapp_url: str | None) -> InlineKeyboardMarkup:
    """Главное меню бота: запуск Mini App, «поделиться» и разделы «о приложении»."""
    builder = InlineKeyboardBuilder()
    rows = 0
    if miniapp_url:
        if miniapp_url.startswith("https://"):
            builder.button(text="🚀 Открыть IQEQ", web_app=WebAppInfo(url=miniapp_url))
        else:
            builder.button(text="🚀 Открыть IQEQ", url=miniapp_url)
        rows = 1
    builder.button(text="💛 Поделиться с друзьями", url=SHARE_URL)
    rows += 1
    builder.button(text="Как это работает", callback_data=CB_ABOUT.format(section="how"))
    builder.button(text="Кому подходит", callback_data=CB_ABOUT.format(section="who"))
    builder.button(text="Зачем IQ и EQ", callback_data=CB_ABOUT.format(section="why"))
    builder.button(text="🔒 Приватность", callback_data=CB_ABOUT.format(section="privacy"))
    builder.button(text="💛 Проект бесплатный", callback_data=CB_ABOUT.format(section="free"))
    builder.adjust(*([1] * rows + [2, 2, 1]))
    return builder.as_markup()
