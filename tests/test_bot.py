from __future__ import annotations

import itertools
from collections.abc import AsyncGenerator
from dataclasses import dataclass, field
from datetime import UTC, datetime
from typing import Any

import pytest
from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.client.session.base import BaseSession
from aiogram.enums import ParseMode
from aiogram.methods import SendMessage, TelegramMethod
from aiogram.types import Chat, Message, MessageEntity, Update, User

from iqeq_bot.__main__ import build_dispatcher
from iqeq_bot.config import BotSettings

BOT_TOKEN = "123456789:" + "A" * 35
USER = User(id=42, is_bot=False, first_name="Test")
CHAT = Chat(id=42, type="private")


class FakeSession(BaseSession):
    def __init__(self) -> None:
        super().__init__()
        self.calls: list[TelegramMethod[Any]] = []

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None) -> Any:
        self.calls.append(method)
        if isinstance(method, SendMessage):
            return Message(message_id=10, date=datetime.now(tz=UTC), chat=CHAT, from_user=USER, text=method.text)
        raise AssertionError(f"Неожиданный вызов API: {method!r}")

    async def stream_content(self, *args: Any, **kwargs: Any) -> AsyncGenerator[bytes, None]:  # pragma: no cover
        raise NotImplementedError
        yield b""

    async def close(self) -> None:
        pass


@dataclass
class Harness:
    session: FakeSession
    dp: Dispatcher
    bot: Bot
    update_ids: itertools.count[int] = field(default_factory=lambda: itertools.count(1))

    async def send_text(self, text: str) -> None:
        entities = [MessageEntity(type="bot_command", offset=0, length=len(text))] if text.startswith("/") else []
        message = Message(
            message_id=10,
            date=datetime.now(tz=UTC),
            chat=CHAT,
            from_user=USER,
            text=text,
            entities=entities,
        )
        await self.dp.feed_update(self.bot, Update(update_id=next(self.update_ids), message=message))

    @property
    def last(self) -> TelegramMethod[Any]:
        assert self.session.calls, "Telegram API не вызывался"
        return self.session.calls[-1]


async def make_harness(settings: BotSettings) -> AsyncGenerator[Harness, None]:
    session = FakeSession()
    bot = Bot(
        token=BOT_TOKEN,
        session=session,
        default=DefaultBotProperties(parse_mode=ParseMode.HTML),
    )
    dp = build_dispatcher(settings)
    yield Harness(session=session, dp=dp, bot=bot)
    await bot.session.close()


@pytest.fixture
def settings() -> BotSettings:
    return BotSettings(
        bot_token=BOT_TOKEN,
        miniapp_url="https://iqeq.example/app",
        _env_file=None,
    )


@pytest.fixture
async def harness(settings: BotSettings) -> AsyncGenerator[Harness, None]:
    async for item in make_harness(settings):
        yield item


async def test_start_opens_miniapp_with_webapp_button(harness: Harness) -> None:
    await harness.send_text("/start")

    call = harness.last
    assert isinstance(call, SendMessage)
    assert "IQEQ" in (call.text or "")
    assert "геолокацией" in (call.text or "")
    assert call.reply_markup is not None
    button = call.reply_markup.inline_keyboard[0][0]
    assert button.web_app is not None
    assert button.web_app.url == "https://iqeq.example/app"


async def test_help_and_fallback_show_button(harness: Harness) -> None:
    await harness.send_text("/help")
    help_call = harness.last
    assert isinstance(help_call, SendMessage)
    assert "Как это работает" in (help_call.text or "")
    assert help_call.reply_markup is not None

    await harness.send_text("привет")
    fallback = harness.last
    assert isinstance(fallback, SendMessage)
    assert "Не понял сообщение" in (fallback.text or "")
    assert fallback.reply_markup is not None


async def test_without_miniapp_url_bot_explains_setup() -> None:
    settings = BotSettings(bot_token=BOT_TOKEN, miniapp_url=None, _env_file=None)
    async for harness in make_harness(settings):
        await harness.send_text("/start")
        call = harness.last
        assert isinstance(call, SendMessage)
        assert "MINIAPP_URL" in (call.text or "")
        assert call.reply_markup is None
