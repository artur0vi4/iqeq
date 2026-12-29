from __future__ import annotations

import asyncio
import contextlib
import hashlib
import logging
import sys

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import BotCommand, ErrorEvent

from .config import BotSettings, ConfigError, load_bot_settings
from .handlers import create_router

logger = logging.getLogger("iqeq_bot")

COMMANDS = [
    BotCommand(command="start", description="Открыть IQEQ"),
    BotCommand(command="help", description="Как это работает"),
]


def build_dispatcher(settings: BotSettings) -> Dispatcher:
    dp = Dispatcher()
    dp.include_router(create_router(settings))

    @dp.errors()
    async def _on_error(event: ErrorEvent) -> bool:
        logger.exception("Необработанная ошибка при обработке update", exc_info=event.exception)
        return True

    return dp


def _webhook_secret(bot_token: str, configured_secret: str | None) -> str:
    if configured_secret:
        return configured_secret
    # Telegram разрешает в secret_token только A-Za-z0-9_-, hex подходит.
    return hashlib.sha256(bot_token.encode()).hexdigest()[:48]


async def _run_polling(bot: Bot, dp: Dispatcher) -> None:
    logger.info("Запуск в режиме long polling")
    await dp.start_polling(bot, allowed_updates=dp.resolve_used_update_types())


async def _run_webhook(bot: Bot, dp: Dispatcher, settings: BotSettings) -> None:
    from aiogram.webhook.aiohttp_server import SimpleRequestHandler, setup_application
    from aiohttp import web

    assert settings.webhook_url is not None
    path = "/" + settings.webhook_path.lstrip("/")
    public_url = settings.webhook_url.rstrip("/") + path
    secret = _webhook_secret(
        bot.token,
        settings.webhook_secret.get_secret_value() if settings.webhook_secret else None,
    )

    await bot.set_webhook(
        url=public_url,
        secret_token=secret,
        allowed_updates=dp.resolve_used_update_types(),
    )
    logger.info("Вебхук установлен: %s", public_url)

    app = web.Application()
    SimpleRequestHandler(dispatcher=dp, bot=bot, secret_token=secret).register(app, path=path)
    setup_application(app, dp, bot=bot)

    runner = web.AppRunner(app)
    await runner.setup()
    site = web.TCPSite(runner, host=settings.webhook_host, port=settings.webhook_port)
    await site.start()
    logger.info("HTTP-сервер слушает %s:%s", settings.webhook_host, settings.webhook_port)

    try:
        await asyncio.Event().wait()
    finally:
        await runner.cleanup()


async def _amain() -> None:
    try:
        settings = load_bot_settings()
    except ConfigError as exc:
        print(f"Ошибка конфигурации: {exc}", file=sys.stderr)
        raise SystemExit(2) from exc

    logging.basicConfig(
        level=settings.log_level.upper(),
        format="%(asctime)s %(levelname)-8s %(name)s: %(message)s",
        datefmt="%H:%M:%S",
    )
    logging.getLogger("aiogram.event").setLevel(logging.WARNING)

    bot = Bot(
        token=settings.bot_token.get_secret_value(),
        default=DefaultBotProperties(parse_mode=ParseMode.HTML, link_preview_is_disabled=True),
    )
    dp = build_dispatcher(settings)
    try:
        await bot.set_my_commands(COMMANDS)
        if settings.webhook_url:
            await _run_webhook(bot, dp, settings)
        else:
            await _run_polling(bot, dp)
    finally:
        await bot.session.close()


def main() -> None:
    with contextlib.suppress(KeyboardInterrupt):
        asyncio.run(_amain())


if __name__ == "__main__":
    main()
