from __future__ import annotations

from pathlib import Path

from aiogram import F, Router
from aiogram.exceptions import TelegramBadRequest
from aiogram.filters import Command, CommandStart
from aiogram.types import CallbackQuery, FSInputFile, Message

from .config import BotSettings
from .keyboards import main_menu_keyboard
from .texts import ABOUT_TEXTS, FALLBACK_TEXT, HELP_TEXT, MAIN_CAPTION, NOT_CONFIGURED_HINT

BANNER_PATH = Path(__file__).resolve().parent / "assets" / "welcome.png"


def create_router(settings: BotSettings) -> Router:
    router = Router(name="iqeq")
    keyboard = main_menu_keyboard(settings.miniapp_url)
    suffix = "" if settings.miniapp_url else NOT_CONFIGURED_HINT
    banner = FSInputFile(BANNER_PATH) if BANNER_PATH.is_file() else None

    async def send_caption(message: Message, text: str) -> None:
        if banner is not None:
            await message.answer_photo(banner, caption=text + suffix, reply_markup=keyboard)
        else:
            await message.answer(text + suffix, reply_markup=keyboard)

    @router.message(CommandStart())
    async def handle_start(message: Message) -> None:
        await send_caption(message, MAIN_CAPTION)

    @router.message(Command("help"))
    async def handle_help(message: Message) -> None:
        await send_caption(message, HELP_TEXT)

    @router.callback_query(F.data.startswith("about:"))
    async def handle_about(callback: CallbackQuery) -> None:
        section = (callback.data or "").removeprefix("about:")
        text = MAIN_CAPTION if section == "main" else ABOUT_TEXTS.get(section, MAIN_CAPTION)
        if section not in ABOUT_TEXTS:
            text = MAIN_CAPTION
        await callback.answer()
        message = callback.message
        if not isinstance(message, Message):
            return
        try:
            if message.photo:
                await message.edit_caption(caption=text + suffix, reply_markup=keyboard)
            else:
                await message.edit_text(text + suffix, reply_markup=keyboard)
        except TelegramBadRequest as exc:
            if "message is not modified" not in exc.message:
                raise

    @router.message()
    async def handle_other(message: Message) -> None:
        await message.answer(FALLBACK_TEXT, reply_markup=keyboard)

    return router
