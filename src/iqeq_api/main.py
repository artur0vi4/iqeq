from __future__ import annotations

import asyncio
import contextlib
import hmac
import logging
from collections.abc import AsyncIterator
from contextlib import asynccontextmanager
from typing import Any

from aiogram import Bot, Dispatcher
from aiogram.client.default import DefaultBotProperties
from aiogram.enums import ParseMode
from aiogram.types import Update
from fastapi import APIRouter, FastAPI, HTTPException, Request, status
from fastapi.staticfiles import StaticFiles
from sqlalchemy.ext.asyncio import async_sessionmaker, create_async_engine

from .config import ApiSettings, load_api_settings
from .db import init_db, normalize_database_url
from .feedback_digest import digest_loop
from .routes import router
from .services import MatchNotifier
from .telegram_webhook import COMMANDS, create_dispatcher, webhook_secret_for

logger = logging.getLogger("iqeq_api")

telegram_router = APIRouter()


@telegram_router.post("/telegram/webhook")
async def telegram_webhook(request: Request) -> dict[str, bool]:
    state = request.app.state
    bot: Bot | None = getattr(state, "bot", None)
    dispatcher: Dispatcher | None = getattr(state, "dispatcher", None)
    if bot is None or dispatcher is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="Bot webhook disabled")

    secret = request.headers.get("X-Telegram-Bot-Api-Secret-Token", "")
    if not hmac.compare_digest(secret, state.webhook_secret or ""):
        raise HTTPException(status_code=status.HTTP_403_FORBIDDEN, detail="Bad webhook secret")

    payload: dict[str, Any] = await request.json()
    await dispatcher.feed_update(bot, Update.model_validate(payload))
    return {"ok": True}


def create_app(settings: ApiSettings | None = None) -> FastAPI:
    app_settings = settings or load_api_settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        app_settings.uploads_dir.mkdir(parents=True, exist_ok=True)
        engine = create_async_engine(normalize_database_url(app_settings.database_url))
        await init_db(engine)
        sessionmaker = async_sessionmaker(engine, expire_on_commit=False)

        bot: Bot | None = None
        if app_settings.notify_matches or app_settings.bot_webhook:
            bot = Bot(
                token=app_settings.bot_token.get_secret_value(),
                default=DefaultBotProperties(parse_mode=ParseMode.HTML, link_preview_is_disabled=True),
            )

        dispatcher: Dispatcher | None = None
        webhook_secret: str | None = None
        if bot is not None and app_settings.bot_webhook:
            public_url = app_settings.public_url
            if public_url:
                dispatcher = create_dispatcher(app_settings)
                webhook_secret = webhook_secret_for(bot.token)
                try:
                    await bot.set_webhook(
                        url=f"{public_url}/telegram/webhook",
                        secret_token=webhook_secret,
                        allowed_updates=dispatcher.resolve_used_update_types(),
                    )
                    await bot.set_my_commands(COMMANDS)
                    logger.info("Telegram webhook установлен: %s/telegram/webhook", public_url)
                except Exception:  # noqa: BLE001 — сервис API должен подняться даже при сбое Telegram
                    logger.exception("Не удалось установить Telegram webhook")
            else:
                logger.warning("BOT_WEBHOOK=true, но публичный адрес не задан (MINIAPP_URL / RENDER_EXTERNAL_URL)")

        app.state.engine = engine
        app.state.sessionmaker = sessionmaker
        app.state.bot = bot
        app.state.dispatcher = dispatcher
        app.state.webhook_secret = webhook_secret
        app.state.notifier = MatchNotifier(bot, app_settings.public_url)

        digest_task: asyncio.Task[None] | None = None
        if bot is not None and app_settings.admin_id is not None and app_settings.feedback_digest_hours > 0:
            digest_task = asyncio.create_task(
                digest_loop(
                    sessionmaker,
                    bot,
                    app_settings.admin_id,
                    app_settings.feedback_digest_hours,
                )
            )

        try:
            yield
        finally:
            if digest_task is not None:
                digest_task.cancel()
                with contextlib.suppress(asyncio.CancelledError):
                    await digest_task
            if bot is not None:
                await bot.session.close()
            await engine.dispose()

    app = FastAPI(title="IQEQ API", version="3.0.0", lifespan=lifespan)
    app.state.settings = app_settings
    app.include_router(router)
    app.include_router(telegram_router)

    @app.middleware("http")
    async def cache_headers(request: Request, call_next):
        response = await call_next(request)
        path = request.url.path
        if path.startswith("/assets/"):
            response.headers.setdefault("Cache-Control", "public, max-age=31536000, immutable")
        elif path == "/" or path.endswith(".html"):
            # index.html всегда свежий: иначе Telegram WebView может держать старую версию.
            response.headers["Cache-Control"] = "no-cache"
        return response

    dist = app_settings.miniapp_dist
    if dist.is_dir() and (dist / "index.html").is_file():
        app.mount("/", StaticFiles(directory=str(dist), html=True), name="miniapp")
    else:

        @app.get("/", include_in_schema=False)
        async def root() -> dict[str, str]:
            return {
                "name": "IQEQ API",
                "docs": "/docs",
                "hint": "Mini App ещё не собран: cd miniapp && npm run build",
            }

    return app
