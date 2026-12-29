from __future__ import annotations

from pathlib import Path

from pydantic import SecretStr, ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict


class ConfigError(RuntimeError):
    """Понятная человеку ошибка конфигурации (показывается при старте)."""


class ApiSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    bot_token: SecretStr
    database_url: str = "sqlite+aiosqlite:///./iqeq.db"
    miniapp_url: str | None = None
    # Render сам подставляет публичный адрес сервиса в RENDER_EXTERNAL_URL.
    render_external_url: str | None = None
    miniapp_dist: Path = Path("miniapp/dist")
    uploads_dir: Path = Path("uploads")
    init_data_max_age: int = 86400
    notify_matches: bool = True
    # Включает приём update'ов от Telegram через POST /telegram/webhook в этом же процессе.
    bot_webhook: bool = False
    # Telegram id автора приложения — ему приходят предложения из Mini App.
    admin_id: int | None = None
    # Раз в сколько часов присылать автору сводку накопленных отзывов (0 — выключить).
    feedback_digest_hours: float = 24.0
    # Только для локальной разработки в обычном браузере (заголовок X-Dev-User).
    dev_auth: bool = False

    @property
    def public_url(self) -> str | None:
        url = self.miniapp_url or self.render_external_url
        return url.rstrip("/") if url else None


def load_api_settings() -> ApiSettings:
    try:
        return ApiSettings()  # type: ignore[call-arg]
    except ValidationError as exc:
        missing = ", ".join(str(err["loc"][0]).upper() for err in exc.errors() if err["type"] == "missing")
        raise ConfigError(
            f"Не заданы переменные окружения: {missing or 'см. ошибку выше'}. Проверь .env (пример — в .env.example)."
        ) from exc
