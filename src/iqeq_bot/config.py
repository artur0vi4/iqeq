from __future__ import annotations

from pydantic import SecretStr, ValidationError
from pydantic_settings import BaseSettings, SettingsConfigDict


class ConfigError(RuntimeError):
    """Понятная человеку ошибка конфигурации (показывается при старте)."""


class BotSettings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
    )

    bot_token: SecretStr
    miniapp_url: str | None = None
    log_level: str = "INFO"

    # Вебхук включается, только если задан webhook_url. Иначе — long polling.
    webhook_url: str | None = None
    webhook_host: str = "0.0.0.0"
    webhook_port: int = 8080
    webhook_path: str = "/webhook"
    webhook_secret: SecretStr | None = None


def load_bot_settings() -> BotSettings:
    try:
        return BotSettings()  # type: ignore[call-arg]
    except ValidationError as exc:
        missing = ", ".join(str(err["loc"][0]).upper() for err in exc.errors() if err["type"] == "missing")
        raise ConfigError(
            f"Не заданы переменные окружения: {missing or 'см. ошибку выше'}. Проверь .env (пример — в .env.example)."
        ) from exc
