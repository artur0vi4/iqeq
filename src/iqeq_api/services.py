from __future__ import annotations

import hashlib
import hmac
import html
import logging
from collections.abc import Iterable
from datetime import datetime

from aiogram import Bot
from aiogram.exceptions import TelegramAPIError
from aiogram.types import InlineKeyboardButton, InlineKeyboardMarkup, WebAppInfo
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import TelegramUser
from .catalog import ICE_BREAKERS
from .db import Decision, Photo, User, utcnow
from .geo import rounded_distance_km
from .schemas import MatchOut, PersonCardOut, PhotoOut, ProfileOut

logger = logging.getLogger(__name__)

MAX_PHOTOS = 3


def photo_secret(bot_token: str) -> str:
    """Секрет для подписи ссылок на фото (выводится из токена бота)."""
    return hashlib.sha256(f"iqeq-photos:{bot_token}".encode()).hexdigest()


def photo_signature(photo_id: int, secret: str) -> str:
    return hmac.new(secret.encode(), str(photo_id).encode(), hashlib.sha256).hexdigest()[:24]


def photo_url(photo_id: int, secret: str) -> str:
    return f"/api/photos/{photo_id}?s={photo_signature(photo_id, secret)}"


async def photos_for_user(session: AsyncSession, user_id: int) -> list[Photo]:
    return list(await session.scalars(select(Photo).where(Photo.user_id == user_id).order_by(Photo.id)))


async def primary_photo_ids(session: AsyncSession, user_ids: Iterable[int]) -> dict[int, int]:
    """user_id -> id первого (главного) фото."""
    ids = list(user_ids)
    if not ids:
        return {}
    rows = await session.scalars(select(Photo).where(Photo.user_id.in_(ids)).order_by(Photo.user_id, Photo.id))
    result: dict[int, int] = {}
    for photo in rows:
        result.setdefault(photo.user_id, photo.id)
    return result


async def ensure_user(session: AsyncSession, tg: TelegramUser) -> User:
    """Возвращает пользователя из БД, создавая запись при первом входе."""
    user = await session.get(User, tg.id)
    if user is None:
        user = User(
            id=tg.id,
            username=tg.username,
            display_name=(tg.first_name or "Гость")[:32],
            looking_for="any",
            goals=[],
            interests=[],
            bio="",
        )
        session.add(user)
        await session.commit()
        await session.refresh(user)
        return user
    if user.username != tg.username:
        user.username = tg.username
        await session.commit()
    return user


def is_profile_complete(user: User) -> bool:
    return bool(
        user.display_name
        and user.age
        and user.city
        and user.gender in ("male", "female")
        and user.goals
        and len(user.interests or []) >= 3
        and user.iq_level is not None
        and user.eq_level is not None
    )


def profile_out(user: User, photos: Iterable[Photo] = (), secret: str = "") -> ProfileOut:
    return ProfileOut(
        id=user.id,
        username=user.username,
        display_name=user.display_name or "",
        age=user.age,
        city=user.city,
        gender=user.gender,
        looking_for=user.looking_for or "any",
        goals=list(user.goals or []),
        interests=list(user.interests or []),
        bio=user.bio or "",
        iq_level=user.iq_level,
        eq_level=user.eq_level,
        iq_verified=bool(user.iq_verified),
        eq_verified=bool(user.eq_verified),
        has_location=user.lat is not None and user.lon is not None,
        hide_distance=bool(user.hide_distance),
        photos=[PhotoOut(id=photo.id, url=photo_url(photo.id, secret)) for photo in photos],
        profile_complete=is_profile_complete(user),
    )


def _shared(me: User, other: User, attr: str) -> list[str]:
    theirs = set(getattr(other, attr) or [])
    return [item for item in (getattr(me, attr) or []) if item in theirs]


def _gender_compatible(a: User, b: User) -> bool:
    if a.gender not in ("male", "female") or b.gender not in ("male", "female"):
        return False
    if a.looking_for not in ("male", "female", "any") or b.looking_for not in ("male", "female", "any"):
        return False
    a_ok = a.looking_for == "any" or a.looking_for == b.gender
    b_ok = b.looking_for == "any" or b.looking_for == a.gender
    return a_ok and b_ok


def is_compatible(me: User, other: User) -> bool:
    """Совместимость: та же клетка IQ×EQ, общая цель и взаимный гендерный фильтр."""
    if other.id == me.id or not is_profile_complete(other):
        return False
    if other.iq_level != me.iq_level or other.eq_level != me.eq_level:
        return False
    if not _shared(me, other, "goals"):
        return False
    return _gender_compatible(me, other)


def distance_km(me: User, other: User) -> float | None:
    # Анонимность: если кто-то из двоих скрывает расстояние — не показываем его вовсе.
    if me.hide_distance or other.hide_distance:
        return None
    return rounded_distance_km(me.lat, me.lon, other.lat, other.lon)


def card_out(me: User, other: User, photo_url_value: str | None = None) -> PersonCardOut:
    return PersonCardOut(
        id=other.id,
        display_name=other.display_name or "",
        age=other.age or 0,
        city=other.city or "",
        goals=list(other.goals or []),
        interests=list(other.interests or []),
        shared_interests=_shared(me, other, "interests"),
        shared_goals=_shared(me, other, "goals"),
        bio=other.bio or "",
        iq_level=other.iq_level or 1,
        eq_level=other.eq_level or 1,
        iq_verified=bool(other.iq_verified),
        eq_verified=bool(other.eq_verified),
        distance_km=distance_km(me, other),
        photo_url=photo_url_value,
    )


def icebreaker_for(a_id: int, b_id: int) -> str:
    key = f"{min(a_id, b_id)}:{max(a_id, b_id)}".encode()
    index = int.from_bytes(hashlib.sha256(key).digest()[:4], "big") % len(ICE_BREAKERS)
    return ICE_BREAKERS[index]


def telegram_link(user: User) -> str:
    if user.username:
        return f"https://t.me/{user.username}"
    return f"tg://user?id={user.id}"


def match_out(me: User, other: User, matched_at: datetime, photo_url_value: str | None = None) -> MatchOut:
    base = card_out(me, other, photo_url_value=photo_url_value)
    return MatchOut(
        **base.model_dump(),
        username=other.username,
        telegram_link=telegram_link(other),
        icebreaker=icebreaker_for(me.id, other.id),
        matched_at=matched_at,
    )


async def list_candidates(session: AsyncSession, me: User, limit: int = 30) -> list[User]:
    decided = select(Decision.to_id).where(Decision.from_id == me.id)
    rows = list(
        await session.scalars(
            select(User).where(
                User.id != me.id,
                User.id.not_in(decided),
                User.iq_level == me.iq_level,
                User.eq_level == me.eq_level,
            )
        )
    )
    candidates = [other for other in rows if is_compatible(me, other)]

    def sort_key(other: User) -> tuple[float, float, float, int]:
        dist = distance_km(me, other)
        return (
            -len(_shared(me, other, "interests")),
            -len(_shared(me, other, "goals")),
            dist if dist is not None else float("inf"),
            other.id,
        )

    candidates.sort(key=sort_key)
    return candidates[:limit]


async def get_decision(session: AsyncSession, from_id: int, to_id: int) -> Decision | None:
    return await session.get(Decision, (from_id, to_id))


async def decide(session: AsyncSession, from_id: int, to_id: int, kind: str) -> None:
    decision = await session.get(Decision, (from_id, to_id))
    if decision is None:
        session.add(Decision(from_id=from_id, to_id=to_id, kind=kind, created_at=utcnow()))
    else:
        decision.kind = kind
        decision.created_at = utcnow()
    await session.commit()


async def list_matches(session: AsyncSession, me: User, secret: str = "") -> list[MatchOut]:
    liked_ids = select(Decision.to_id).where(Decision.from_id == me.id, Decision.kind == "like")
    reciprocal = list(
        await session.scalars(
            select(Decision).where(
                Decision.to_id == me.id,
                Decision.kind == "like",
                Decision.from_id.in_(liked_ids),
            )
        )
    )
    if not reciprocal:
        return []
    by_id = {decision.from_id: decision for decision in reciprocal}
    others = [
        other
        for other in await session.scalars(select(User).where(User.id.in_(by_id.keys())))
        if is_profile_complete(other)
    ]
    primary = await primary_photo_ids(session, [other.id for other in others])
    matches = [
        match_out(
            me,
            other,
            by_id[other.id].created_at,
            photo_url_value=photo_url(primary[other.id], secret) if other.id in primary else None,
        )
        for other in others
    ]
    matches.sort(key=lambda match: match.matched_at, reverse=True)
    return matches


class MatchNotifier:
    """Уведомления о взаимной симпатии через Telegram-бота (best effort)."""

    def __init__(self, bot: Bot | None = None, miniapp_url: str | None = None) -> None:
        self._bot = bot
        self._miniapp_url = miniapp_url

    async def notify_match(self, first: User, second: User, icebreaker: str) -> None:
        if self._bot is None:
            return
        await self._notify(first, second, icebreaker)
        await self._notify(second, first, icebreaker)

    async def notify_feedback(self, admin_id: int | None, user: User, text: str, category: str = "other") -> None:
        """Пересылает предложение пользователя автору приложения в Telegram (best effort)."""
        if self._bot is None or admin_id is None:
            return
        from .feedback_digest import CATEGORY_LABELS

        label = CATEGORY_LABELS.get(category, "Другое")
        who = html.escape(user.display_name or "Пользователь")
        contact = f"@{user.username}" if user.username else f"id {user.id}"
        message = (
            f"💡 <b>Новое сообщение из IQEQ — {label}</b>\n\n"
            f"От: <b>{who}</b> ({html.escape(contact)}, id {user.id})\n\n"
            f"{html.escape(text)}"
        )
        try:
            await self._bot.send_message(admin_id, message)
        except TelegramAPIError as exc:
            logger.warning("Не удалось отправить feedback админу %s: %s", admin_id, exc)

    async def _notify(self, target: User, peer: User, icebreaker: str) -> None:
        if self._bot is None:
            return
        link = telegram_link(peer)
        text = (
            "💘 <b>Взаимная симпатия!</b>\n\n"
            f"Тебе ответил(а) <b>{html.escape(peer.display_name or 'кто-то')}</b> — {html.escape(link)}\n\n"
            f"Ледокол для старта: <i>{html.escape(icebreaker)}</i>"
        )
        markup = None
        if self._miniapp_url and self._miniapp_url.startswith("https://"):
            markup = InlineKeyboardMarkup(
                inline_keyboard=[
                    [InlineKeyboardButton(text="💬 Открыть IQEQ", web_app=WebAppInfo(url=self._miniapp_url))]
                ]
            )
        try:
            await self._bot.send_message(target.id, text, reply_markup=markup)
        except TelegramAPIError as exc:
            logger.warning("Не удалось отправить уведомление о мэтче user_id=%s: %s", target.id, exc)
