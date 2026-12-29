from __future__ import annotations

import hashlib
import hmac
import json
import time
from dataclasses import dataclass
from urllib.parse import parse_qsl


class InitDataError(ValueError):
    """Подпись initData не прошла проверку или данные устарели."""


@dataclass(frozen=True)
class TelegramUser:
    id: int
    username: str | None
    first_name: str
    last_name: str | None = None
    language_code: str | None = None


def validate_init_data(
    init_data: str,
    bot_token: str,
    max_age: int = 86400,
    now: float | None = None,
) -> TelegramUser:
    """Проверяет подпись Telegram WebApp initData по алгоритму из документации."""
    if not init_data:
        raise InitDataError("пустые данные авторизации")

    try:
        pairs = parse_qsl(init_data, keep_blank_values=True, strict_parsing=True)
    except ValueError as exc:
        raise InitDataError("некорректный формат") from exc

    data = dict(pairs)
    received_hash = data.pop("hash", None)
    if not received_hash:
        raise InitDataError("нет подписи")

    data_check_string = "\n".join(f"{key}={value}" for key, value in sorted(data.items()))
    secret_key = hmac.new(b"WebAppData", bot_token.encode(), hashlib.sha256).digest()
    computed = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    if not hmac.compare_digest(computed, received_hash):
        raise InitDataError("подпись не совпадает")

    try:
        auth_date = int(data.get("auth_date", "0"))
    except ValueError as exc:
        raise InitDataError("битая дата авторизации") from exc
    if max_age > 0 and abs((now if now is not None else time.time()) - auth_date) > max_age:
        raise InitDataError("данные авторизации устарели")

    raw_user = data.get("user")
    if not raw_user:
        raise InitDataError("нет данных пользователя")
    try:
        payload = json.loads(raw_user)
    except json.JSONDecodeError as exc:
        raise InitDataError("битые данные пользователя") from exc

    try:
        user_id = int(payload["id"])
        first_name = str(payload.get("first_name") or "Гость")
    except (KeyError, TypeError, ValueError) as exc:
        raise InitDataError("в данных пользователя нет id") from exc

    return TelegramUser(
        id=user_id,
        username=payload.get("username"),
        first_name=first_name,
        last_name=payload.get("last_name"),
        language_code=payload.get("language_code"),
    )
