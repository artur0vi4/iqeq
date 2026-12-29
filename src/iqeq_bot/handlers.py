from __future__ import annotations

from aiogram import Router
from aiogram.filters import Command, CommandStart
from aiogram.types import Message

from .config import BotSettings
from .keyboards import open_app_keyboard

WELCOME_TEXT = (
    "👋 <b>IQEQ — знакомства по уму и эмпатии</b>\n\n"
    "Пройди короткий тест или укажи свой IQ и EQ — и мы покажем людей из твоей категории, "
    "с которыми совпадают интересы и цели.\n\n"
    "Нравится анкета — жми «❤️». Если симпатия взаимная, бот сразу пришлёт контакт и ледокол для старта.\n\n"
    "📍 Поделишься геолокацией — покажем примерное расстояние до человека. Точный адрес не видит никто."
)

HELP_TEXT = (
    "ℹ️ <b>Как это работает</b>\n\n"
    "1. Заполняешь короткую анкету: имя, возраст, город, цель знакомства и интересы.\n"
    "2. Указываешь IQ и EQ: проходишь тест (будет бейдж «проверено») или выбираешь сам.\n"
    "3. Листаешь ленту людей из своей категории IQ × EQ с общими целями и интересами.\n"
    "4. Взаимная симпатия — получаешь контакт и вопрос-ледокол.\n\n"
    "Один бот и одно приложение — вместо десятка чатов."
)

NOT_CONFIGURED_HINT = "\n\n⚠️ Приложение пока не подключено: администратору нужно задать <code>MINIAPP_URL</code>."

FALLBACK_TEXT = "🤔 Не понял сообщение. Нажми /start, чтобы открыть IQEQ."


def create_router(settings: BotSettings) -> Router:
    router = Router(name="iqeq")
    keyboard = open_app_keyboard(settings.miniapp_url)
    suffix = "" if settings.miniapp_url else NOT_CONFIGURED_HINT

    @router.message(CommandStart())
    async def handle_start(message: Message) -> None:
        await message.answer(WELCOME_TEXT + suffix, reply_markup=keyboard)

    @router.message(Command("help"))
    async def handle_help(message: Message) -> None:
        await message.answer(HELP_TEXT + suffix, reply_markup=keyboard)

    @router.message()
    async def handle_other(message: Message) -> None:
        await message.answer(FALLBACK_TEXT, reply_markup=keyboard)

    return router
