from __future__ import annotations

import logging
from collections.abc import AsyncIterator
from datetime import timedelta
from typing import Annotated, Any

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response, status
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import InitDataError, TelegramUser, validate_init_data
from .catalog import (
    EQ_LEVEL_LABELS,
    GENDERS,
    GOALS,
    INTERESTS,
    IQ_LEVEL_LABELS,
    LOOKING_FOR,
)
from .config import ApiSettings
from .db import Feedback, User, utcnow
from .geo import round_coords
from .geocode import search_places
from .quiz import (
    EQ_QUESTIONS,
    EQ_SCALE,
    IQ_QUESTIONS,
    eq_level_for,
    iq_level_for,
    score_eq,
    score_iq,
)
from .schemas import (
    AnswersIn,
    DecisionOut,
    EqQuestionOut,
    FeedbackIn,
    FeedbackOut,
    FeedOut,
    GeoPlaceOut,
    GeoSuggestOut,
    IqQuestionOut,
    LevelsUpdate,
    LocationIn,
    MatchesOut,
    MetaOut,
    PrivacyUpdate,
    ProfileEnvelope,
    ProfileUpdate,
    QuizOut,
    QuizResultOut,
)
from .services import (
    MatchNotifier,
    card_out,
    decide,
    ensure_user,
    get_decision,
    icebreaker_for,
    is_profile_complete,
    list_candidates,
    list_matches,
    match_out,
    profile_out,
)

logger = logging.getLogger("iqeq_api.client")

router = APIRouter(prefix="/api")


def _settings(request: Request) -> ApiSettings:
    return request.app.state.settings


async def get_session(request: Request) -> AsyncIterator[AsyncSession]:
    async with request.app.state.sessionmaker() as session:
        yield session


async def get_tg_user(request: Request) -> TelegramUser:
    settings = _settings(request)
    init_data = request.headers.get("X-Telegram-Init-Data") or ""
    if not init_data:
        auth = request.headers.get("Authorization", "")
        if auth.lower().startswith("tma "):
            init_data = auth[4:].strip()

    if init_data:
        try:
            return validate_init_data(init_data, settings.bot_token.get_secret_value(), settings.init_data_max_age)
        except InitDataError as exc:
            raise HTTPException(
                status_code=status.HTTP_401_UNAUTHORIZED,
                detail=f"Авторизация не прошла: {exc}",
            ) from exc

    if settings.dev_auth:
        dev = request.headers.get("X-Dev-User")
        if dev:
            parts = dev.split(":")
            try:
                user_id = int(parts[0])
            except ValueError as exc:
                raise HTTPException(status_code=401, detail="X-Dev-User должен начинаться с числового id") from exc
            first_name = parts[1] if len(parts) > 1 and parts[1] else "Гость"
            username = parts[2] if len(parts) > 2 and parts[2] else None
            return TelegramUser(id=user_id, username=username, first_name=first_name)

    raise HTTPException(status_code=status.HTTP_401_UNAUTHORIZED, detail="Нужна авторизация через Telegram")


SessionDep = Annotated[AsyncSession, Depends(get_session)]
TgUserDep = Annotated[TelegramUser, Depends(get_tg_user)]


@router.get("/health")
async def health() -> dict[str, str]:
    return {"status": "ok"}


@router.get("/db-ping")
async def db_ping(session: SessionDep) -> dict[str, str]:
    """Проверка БД для внешнего keep-alive (Render + Supabase не засыпают)."""
    await session.execute(text("SELECT 1"))
    return {"db": "ok"}


@router.post("/client-log", status_code=status.HTTP_204_NO_CONTENT)
async def client_log(payload: dict[str, Any]) -> Response:
    """Диагностические события из Mini App (boot, ошибки JS). Без секретов и без авторизации."""
    safe = {
        key: value if isinstance(value, (int, float, bool)) else str(value)[:300]
        for key, value in list(payload.items())[:20]
    }
    logger.info("mini app: %s", safe)
    return Response(status_code=status.HTTP_204_NO_CONTENT)


@router.get("/meta", response_model=MetaOut)
async def meta() -> MetaOut:
    return MetaOut(
        goals=GOALS,
        interests=list(INTERESTS),
        genders=GENDERS,
        looking_for=LOOKING_FOR,
        iq_levels=IQ_LEVEL_LABELS,
        eq_levels=EQ_LEVEL_LABELS,
    )


@router.get("/me", response_model=ProfileEnvelope)
async def get_me(
    tg_user: TgUserDep,
    session: SessionDep,
) -> ProfileEnvelope:
    user = await ensure_user(session, tg_user)
    return ProfileEnvelope(profile=profile_out(user))


@router.put("/me", response_model=ProfileEnvelope)
async def update_me(
    payload: ProfileUpdate,
    tg_user: TgUserDep,
    session: SessionDep,
) -> ProfileEnvelope:
    user = await ensure_user(session, tg_user)
    for field, value in payload.model_dump().items():
        setattr(user, field, value)
    await session.commit()
    return ProfileEnvelope(profile=profile_out(user))


@router.put("/me/levels", response_model=ProfileEnvelope)
async def update_levels(
    payload: LevelsUpdate,
    tg_user: TgUserDep,
    session: SessionDep,
) -> ProfileEnvelope:
    user = await ensure_user(session, tg_user)
    if payload.iq_level is not None:
        if user.iq_verified:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="IQ уже подтверждён тестом — перепройди тест, чтобы изменить уровень",
            )
        user.iq_level = payload.iq_level
    if payload.eq_level is not None:
        if user.eq_verified:
            raise HTTPException(
                status_code=status.HTTP_409_CONFLICT,
                detail="EQ уже подтверждён тестом — перепройди тест, чтобы изменить уровень",
            )
        user.eq_level = payload.eq_level
    await session.commit()
    return ProfileEnvelope(profile=profile_out(user))


@router.put("/me/location", response_model=ProfileEnvelope)
async def update_location(
    payload: LocationIn,
    tg_user: TgUserDep,
    session: SessionDep,
) -> ProfileEnvelope:
    user = await ensure_user(session, tg_user)
    # Точный адрес не храним: только округлённые координаты (~1 км).
    user.lat, user.lon = round_coords(payload.lat, payload.lon)
    await session.commit()
    return ProfileEnvelope(profile=profile_out(user))


@router.put("/me/privacy", response_model=ProfileEnvelope)
async def update_privacy(
    payload: PrivacyUpdate,
    tg_user: TgUserDep,
    session: SessionDep,
) -> ProfileEnvelope:
    """Настройки анонимности: скрыть расстояние от других (и не видеть его самому)."""
    user = await ensure_user(session, tg_user)
    user.hide_distance = payload.hide_distance
    await session.commit()
    return ProfileEnvelope(profile=profile_out(user))


@router.post("/feedback", response_model=FeedbackOut)
async def send_feedback(
    payload: FeedbackIn,
    request: Request,
    tg_user: TgUserDep,
    session: SessionDep,
) -> FeedbackOut:
    """Предложение/отзыв от пользователя: сохраняем и пересылаем автору в Telegram."""
    me = await ensure_user(session, tg_user)
    cutoff = utcnow() - timedelta(seconds=30)
    recent = await session.scalar(
        select(Feedback.id).where(Feedback.user_id == me.id, Feedback.created_at >= cutoff).limit(1)
    )
    if recent is not None:
        raise HTTPException(status_code=429, detail="Слишком часто — попробуй отправить чуть позже")
    session.add(Feedback(user_id=me.id, text=payload.text, category=payload.category))
    await session.commit()
    notifier: MatchNotifier = request.app.state.notifier
    await notifier.notify_feedback(request.app.state.settings.admin_id, me, payload.text, payload.category)
    return FeedbackOut(ok=True)


@router.get("/geo/search", response_model=GeoSuggestOut)
async def geo_search(
    q: Annotated[str, Query(min_length=2, max_length=120)],
    _: TgUserDep,
) -> GeoSuggestOut:
    """Поиск адреса/места (например, «Шереметьево») через OpenStreetMap Nominatim."""
    try:
        places = await search_places(q)
    except Exception:  # noqa: BLE001 — сеть/таймаут геокодера не должны ронять приложение
        logger.exception("Ошибка геопоиска по запросу %r", q[:60])
        raise HTTPException(
            status_code=status.HTTP_502_BAD_GATEWAY,
            detail="Геопоиск временно недоступен — выбери город из списка или поделись геолокацией",
        ) from None
    return GeoSuggestOut(items=[GeoPlaceOut(label=p.label, lat=p.lat, lon=p.lon) for p in places])


@router.delete("/me/location", response_model=ProfileEnvelope)
async def delete_location(
    tg_user: TgUserDep,
    session: SessionDep,
) -> ProfileEnvelope:
    user = await ensure_user(session, tg_user)
    user.lat = None
    user.lon = None
    await session.commit()
    return ProfileEnvelope(profile=profile_out(user))


@router.get("/quiz", response_model=QuizOut)
async def get_quiz(_: TgUserDep) -> QuizOut:
    return QuizOut(
        iq=[IqQuestionOut(id=q.id, text=q.text, options=list(q.options)) for q in IQ_QUESTIONS],
        eq=[EqQuestionOut(id=q.id, text=q.text) for q in EQ_QUESTIONS],
        eq_scale=list(EQ_SCALE),
    )


@router.post("/quiz/iq", response_model=QuizResultOut)
async def submit_iq(
    payload: AnswersIn,
    tg_user: TgUserDep,
    session: SessionDep,
) -> QuizResultOut:
    user = await ensure_user(session, tg_user)
    expected_ids = {q.id for q in IQ_QUESTIONS}
    if set(payload.answers) != expected_ids:
        raise HTTPException(status_code=422, detail="Нужно ответить на все вопросы теста IQ")
    for question in IQ_QUESTIONS:
        if not 0 <= payload.answers[question.id] < len(question.options):
            raise HTTPException(status_code=422, detail="Недопустимый вариант ответа")
    score, total = score_iq(payload.answers)
    level = iq_level_for(score, total)
    user.iq_level = level
    user.iq_score = score
    user.iq_verified = True
    await session.commit()
    return QuizResultOut(level=level, label=IQ_LEVEL_LABELS[level], score=score, max_score=total, verified=True)


@router.post("/quiz/eq", response_model=QuizResultOut)
async def submit_eq(
    payload: AnswersIn,
    tg_user: TgUserDep,
    session: SessionDep,
) -> QuizResultOut:
    user = await ensure_user(session, tg_user)
    expected_ids = {q.id for q in EQ_QUESTIONS}
    if set(payload.answers) != expected_ids:
        raise HTTPException(status_code=422, detail="Нужно ответить на все вопросы теста EQ")
    if any(not 1 <= value <= 5 for value in payload.answers.values()):
        raise HTTPException(status_code=422, detail="Ответы EQ должны быть от 1 до 5")
    score, total = score_eq(payload.answers)
    level = eq_level_for(score)
    user.eq_level = level
    user.eq_score = score
    user.eq_verified = True
    await session.commit()
    return QuizResultOut(level=level, label=EQ_LEVEL_LABELS[level], score=score, max_score=total, verified=True)


@router.get("/feed", response_model=FeedOut)
async def feed(
    tg_user: TgUserDep,
    session: SessionDep,
) -> FeedOut:
    user = await ensure_user(session, tg_user)
    if not is_profile_complete(user):
        raise HTTPException(status_code=409, detail="Сначала заполни профиль и укажи IQ и EQ")
    candidates = await list_candidates(session, user)
    return FeedOut(items=[card_out(user, other) for other in candidates])


async def _load_target(session: AsyncSession, me: User, target_id: int) -> User:
    target = await session.get(User, target_id)
    if target is None or target.id == me.id or not is_profile_complete(target):
        raise HTTPException(status_code=404, detail="Пользователь не найден")
    return target


@router.post("/feed/{target_id}/like", response_model=DecisionOut)
async def like_user(
    target_id: int,
    request: Request,
    tg_user: TgUserDep,
    session: SessionDep,
) -> DecisionOut:
    me = await ensure_user(session, tg_user)
    if not is_profile_complete(me):
        raise HTTPException(status_code=409, detail="Сначала заполни профиль и укажи IQ и EQ")
    target = await _load_target(session, me, target_id)

    existing = await get_decision(session, me.id, target.id)
    already_liked = existing is not None and existing.kind == "like"
    await decide(session, me.id, target.id, "like")

    reverse = await get_decision(session, target.id, me.id)
    if reverse is not None and reverse.kind == "like":
        match = match_out(me, target, reverse.created_at)
        if not already_liked:
            notifier: MatchNotifier = request.app.state.notifier
            await notifier.notify_match(me, target, icebreaker_for(me.id, target.id))
        return DecisionOut(matched=True, match=match)
    return DecisionOut(matched=False, match=None)


@router.post("/feed/{target_id}/pass", response_model=DecisionOut)
async def pass_user(
    target_id: int,
    tg_user: TgUserDep,
    session: SessionDep,
) -> DecisionOut:
    me = await ensure_user(session, tg_user)
    if not is_profile_complete(me):
        raise HTTPException(status_code=409, detail="Сначала заполни профиль и укажи IQ и EQ")
    target = await _load_target(session, me, target_id)
    await decide(session, me.id, target.id, "pass")
    return DecisionOut(matched=False, match=None)


@router.get("/matches", response_model=MatchesOut)
async def get_matches(
    tg_user: TgUserDep,
    session: SessionDep,
) -> MatchesOut:
    me = await ensure_user(session, tg_user)
    if not is_profile_complete(me):
        raise HTTPException(status_code=409, detail="Сначала заполни профиль и укажи IQ и EQ")
    return MatchesOut(items=await list_matches(session, me))
