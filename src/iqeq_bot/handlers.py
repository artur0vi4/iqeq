from __future__ import annotations

import logging
from pathlib import Path

from aiogram import F, Router
from aiogram.exceptions import TelegramBadRequest
from aiogram.filters import Command, CommandStart
from aiogram.types import CallbackQuery, ChatMemberUpdated, FSInputFile, Message

from .config import BotSettings
from .keyboards import main_menu_keyboard
from .texts import ABOUT_TEXTS, FALLBACK_TEXT, HELP_TEXT, MAIN_CAPTION, NOT_CONFIGURED_HINT

logger = logging.getLogger(__name__)
BANNER_PATH = Path(__file__).resolve().parent / "assets" / "welcome.png"
CHANNEL_ID_FILE = Path(".tools") / "channel_id.txt"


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

    @router.my_chat_member()
    async def handle_my_chat_member(event: ChatMemberUpdated) -> None:
        """Когда бота добавляют в канал — запоминаем id канала, чтобы можно было публиковать анонсы."""
        chat = event.chat
        if chat.type != "channel":
            return
        status = event.new_chat_member.status
        logger.info("Бот в канале %s (%s): статус %s", chat.title, chat.id, status)
        try:
            CHANNEL_ID_FILE.parent.mkdir(exist_ok=True)
            CHANNEL_ID_FILE.write_text(
                f"{chat.id}\n{chat.title or ''}\n{status}\n",
                encoding="utf-8",
            )
        except OSError:
            logger.exception("Не удалось сохранить id канала")

    @router.message()
    async def handle_other(message: Message) -> None:
        await message.answer(FALLBACK_TEXT, reply_markup=keyboard)

    return router
