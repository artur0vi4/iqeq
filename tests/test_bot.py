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
from aiogram.methods import (
    AnswerCallbackQuery,
    EditMessageText,
    SendMessage,
    SendPhoto,
    TelegramMethod,
)
from aiogram.types import CallbackQuery, Chat, Message, MessageEntity, Update, User

from iqeq_bot.__main__ import build_dispatcher
from iqeq_bot.config import BotSettings
from iqeq_bot.handlers import BANNER_PATH

BOT_TOKEN = "123456789:" + "A" * 35
USER = User(id=42, is_bot=False, first_name="Test")
CHAT = Chat(id=42, type="private")


class FakeSession(BaseSession):
    def __init__(self) -> None:
        super().__init__()
        self.calls: list[TelegramMethod[Any]] = []

    async def make_request(self, bot: Bot, method: TelegramMethod[Any], timeout: int | None = None) -> Any:
        self.calls.append(method)
        if isinstance(method, AnswerCallbackQuery):
            return True
        if isinstance(method, (SendMessage, SendPhoto, EditMessageText)):
            return Message(message_id=10, date=datetime.now(tz=UTC), chat=CHAT, from_user=USER, text="x")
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

    async def click(self, data: str) -> None:
        callback = CallbackQuery(
            id="cb-1",
            from_user=USER,
            chat_instance="ci",
            data=data,
            message=Message(message_id=10, date=datetime.now(tz=UTC), chat=CHAT, from_user=USER, text="IQEQ"),
        )
        await self.dp.feed_update(self.bot, Update(update_id=next(self.update_ids), callback_query=callback))

    @property
    def last(self) -> TelegramMethod[Any]:
        assert self.session.calls, "Telegram API не вызывался"
        return self.session.calls[-1]


def callback_buttons(markup: Any) -> list[str]:
    assert markup is not None
    return [button.callback_data for row in markup.inline_keyboard for button in row if button.callback_data]


async def make_harness(settings: BotSettings) -> AsyncGenerator[Harness, None]:
    session = FakeSession()
    bot = Bot(token=BOT_TOKEN, session=session, default=DefaultBotProperties(parse_mode=ParseMode.HTML))
    dp = build_dispatcher(settings)
    yield Harness(session=session, dp=dp, bot=bot)
    await bot.session.close()


@pytest.fixture
def settings() -> BotSettings:
    return BotSettings(bot_token=BOT_TOKEN, miniapp_url="https://iqeq.example/app", _env_file=None)


@pytest.fixture
async def harness(settings: BotSettings) -> AsyncGenerator[Harness, None]:
    async for item in make_harness(settings):
        yield item


async def test_banner_asset_exists() -> None:
    assert BANNER_PATH.is_file()


async def test_start_sends_branded_photo_with_webapp_and_about_buttons(harness: Harness) -> None:
    await harness.send_text("/start")

    call = harness.last
    assert isinstance(call, SendPhoto)
    assert "IQ&amp;EQ" in (call.caption or "")
    assert "Как это работает" in (call.caption or "")
    assert call.reply_markup is not None
    flat = [button for row in call.reply_markup.inline_keyboard for button in row]
    web_buttons = [button for button in flat if button.web_app]
    assert len(web_buttons) == 1
    assert web_buttons[0].web_app.url == "https://iqeq.example/app"
    share_buttons = [button for button in flat if button.url and button.url.startswith("https://t.me/share/url")]
    assert len(share_buttons) == 1
    assert callback_buttons(call.reply_markup) == [
        "about:how",
        "about:who",
        "about:why",
        "about:privacy",
        "about:free",
    ]


async def test_help_sends_guide(harness: Harness) -> None:
    await harness.send_text("/help")

    call = harness.last
    assert isinstance(call, SendPhoto)
    assert "как всё устроено" in (call.caption or "")


@pytest.mark.parametrize(
    ("section", "needle"),
    [
        ("how", "Как это работает"),
        ("who", "Кому подходит"),
        ("why", "Зачем IQ и EQ"),
        ("privacy", "Приватность"),
        ("free", "полностью бесплатный"),
    ],
)
async def test_about_buttons_switch_text(harness: Harness, section: str, needle: str) -> None:
    await harness.click(f"about:{section}")

    answer = harness.session.calls[-2]
    assert isinstance(answer, AnswerCallbackQuery)
    call = harness.last
    assert isinstance(call, EditMessageText)
    assert needle in (call.text or "")
    assert callback_buttons(call.reply_markup) == [
        "about:how",
        "about:who",
        "about:why",
        "about:privacy",
        "about:free",
    ]


async def test_unknown_text_gets_hint(harness: Harness) -> None:
    await harness.send_text("привет")

    call = harness.last
    assert isinstance(call, SendMessage)
    assert "Не понял сообщение" in (call.text or "")
    assert call.reply_markup is not None


async def test_without_miniapp_url_bot_explains_setup() -> None:
    settings = BotSettings(bot_token=BOT_TOKEN, miniapp_url=None, _env_file=None)
    async for harness in make_harness(settings):
        await harness.send_text("/start")
        call = harness.last
        assert isinstance(call, SendPhoto)
        assert "MINIAPP_URL" in (call.caption or "")
        flat = [button for row in call.reply_markup.inline_keyboard for button in row]
        assert not any(button.web_app for button in flat)
