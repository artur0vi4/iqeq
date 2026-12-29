from __future__ import annotations

import hashlib
import hmac
import json
import time
from collections.abc import AsyncGenerator
from dataclasses import dataclass
from pathlib import Path
from urllib.parse import urlencode

import httpx
import pytest
from pydantic import SecretStr
from sqlalchemy import select

from iqeq_api.config import ApiSettings
from iqeq_api.db import Feedback, User
from iqeq_api.geo import rounded_distance_km
from iqeq_api.main import create_app
from iqeq_api.quiz import EQ_QUESTIONS, IQ_QUESTIONS

TEST_TOKEN = "123456789:" + "A" * 35
GOOD_IQ_ANSWERS = {str(q.id): q.correct for q in IQ_QUESTIONS}
GOOD_EQ_ANSWERS = {str(q.id): (1 if q.reverse else 5) for q in EQ_QUESTIONS}


def make_init_data(
    user_id: int,
    *,
    username: str | None = "tester",
    first_name: str = "Тест",
    auth_date: int | None = None,
    token: str = TEST_TOKEN,
) -> str:
    user: dict[str, object] = {"id": user_id, "first_name": first_name}
    if username:
        user["username"] = username
    fields = {
        "auth_date": str(auth_date if auth_date is not None else int(time.time())),
        "query_id": "AAFfakeQueryId",
        "user": json.dumps(user, separators=(",", ":"), ensure_ascii=False),
    }
    data_check_string = "\n".join(f"{key}={value}" for key, value in sorted(fields.items()))
    secret_key = hmac.new(b"WebAppData", token.encode(), hashlib.sha256).digest()
    fields["hash"] = hmac.new(secret_key, data_check_string.encode(), hashlib.sha256).hexdigest()
    return urlencode(fields)


def headers_for(user_id: int, *, username: str | None = "tester", first_name: str = "Тест") -> dict[str, str]:
    return {"X-Telegram-Init-Data": make_init_data(user_id, username=username, first_name=first_name)}


@dataclass
class Api:
    client: httpx.AsyncClient
    app: object


@pytest.fixture
async def api(tmp_path: Path) -> AsyncGenerator[Api, None]:
    settings = ApiSettings(
        bot_token=SecretStr(TEST_TOKEN),
        database_url=f"sqlite+aiosqlite:///{(tmp_path / 'test.db').as_posix()}",
        miniapp_dist=tmp_path / "no-dist",
        uploads_dir=tmp_path / "uploads",
        notify_matches=False,
        dev_auth=False,
        _env_file=None,
    )
    app = create_app(settings)
    async with app.router.lifespan_context(app):
        transport = httpx.ASGITransport(app=app)
        async with httpx.AsyncClient(transport=transport, base_url="http://test") as client:
            yield Api(client=client, app=app)


_UNSET = object()


async def complete_profile(
    api: Api,
    user_id: int,
    *,
    username: str | None | object = _UNSET,
    first_name: str = "Тест",
    iq_level: int = 2,
    eq_level: int = 2,
    **overrides: object,
) -> dict[str, str]:
    if username is _UNSET:
        username = f"user{user_id}"
    headers = headers_for(user_id, username=username, first_name=first_name)
    payload: dict[str, object] = {
        "display_name": first_name,
        "age": 25,
        "city": "Москва",
        "gender": "female",
        "looking_for": "any",
        "goals": ["romance", "friends"],
        "interests": ["Книги", "Наука", "Музыка"],
        "bio": "Привет!",
    }
    payload.update(overrides)
    response = await api.client.put("/api/me", json=payload, headers=headers)
    assert response.status_code == 200, response.text
    response = await api.client.put(
        "/api/me/levels",
        json={"iq_level": iq_level, "eq_level": eq_level},
        headers=headers,
    )
    assert response.status_code == 200, response.text
    return headers


async def test_health_and_meta_are_public(api: Api) -> None:
    assert (await api.client.get("/api/health")).json() == {"status": "ok"}
    assert (await api.client.get("/api/db-ping")).json() == {"db": "ok"}
    assert (await api.client.post("/api/client-log", json={"event": "boot", "ua": "test"})).status_code == 204
    meta = (await api.client.get("/api/meta")).json()
    assert meta["goals"]["romance"] == "Отношения"
    assert len(meta["interests"]) == 15
    assert meta["iq_levels"]["3"] == "121+"
    assert meta["eq_levels"]["1"] == "Низкий"


async def test_auth_is_required_and_validated(api: Api) -> None:
    assert (await api.client.get("/api/me")).status_code == 401

    bad = await api.client.get("/api/me", headers={"X-Telegram-Init-Data": "user=1&hash=deadbeef"})
    assert bad.status_code == 401

    expired = make_init_data(1, auth_date=int(time.time()) - 10 * 86400)
    response = await api.client.get("/api/me", headers={"X-Telegram-Init-Data": expired})
    assert response.status_code == 401

    tampered = make_init_data(1).replace("user_id", "user_id") + "x"
    response = await api.client.get("/api/me", headers={"X-Telegram-Init-Data": tampered})
    assert response.status_code == 401


async def test_first_login_creates_incomplete_profile(api: Api) -> None:
    response = await api.client.get("/api/me", headers=headers_for(100, first_name="Аня"))
    assert response.status_code == 200
    profile = response.json()["profile"]
    assert profile["id"] == 100
    assert profile["display_name"] == "Аня"
    assert profile["profile_complete"] is False
    assert profile["has_location"] is False
    assert "lat" not in profile and "lon" not in profile


async def test_profile_validation(api: Api) -> None:
    headers = headers_for(100)
    base = {
        "display_name": "Аня",
        "age": 17,
        "city": "Москва",
        "gender": "female",
        "looking_for": "male",
        "goals": ["friends"],
        "interests": ["Книги", "Наука", "Музыка"],
        "bio": "",
    }
    assert (await api.client.put("/api/me", json=base, headers=headers)).status_code == 422

    too_few = {**base, "age": 25, "interests": ["Книги", "Наука"]}
    assert (await api.client.put("/api/me", json=too_few, headers=headers)).status_code == 422

    unknown = {**base, "age": 25, "interests": ["Книги", "Наука", "Квантовая алхимия"]}
    assert (await api.client.put("/api/me", json=unknown, headers=headers)).status_code == 422

    no_goals = {**base, "age": 25, "goals": []}
    assert (await api.client.put("/api/me", json=no_goals, headers=headers)).status_code == 422

    ok = await api.client.put("/api/me", json={**base, "age": 25}, headers=headers)
    assert ok.status_code == 200
    profile = ok.json()["profile"]
    assert profile["profile_complete"] is False  # ещё нет IQ и EQ

    feed = await api.client.get("/api/feed", headers=headers)
    assert feed.status_code == 409


async def test_self_levels_then_test_overrides_and_locks(api: Api) -> None:
    headers = headers_for(100)
    await api.client.put(
        "/api/me",
        json={
            "display_name": "Аня",
            "age": 25,
            "city": "Москва",
            "gender": "female",
            "looking_for": "any",
            "goals": ["friends"],
            "interests": ["Книги", "Наука", "Музыка"],
        },
        headers=headers,
    )
    response = await api.client.put("/api/me/levels", json={"iq_level": 1, "eq_level": 2}, headers=headers)
    profile = response.json()["profile"]
    assert profile["profile_complete"] is True
    assert (profile["iq_level"], profile["iq_verified"]) == (1, False)
    assert (profile["eq_level"], profile["eq_verified"]) == (2, False)

    quiz = (await api.client.get("/api/quiz", headers=headers)).json()
    assert len(quiz["iq"]) == len(IQ_QUESTIONS)
    assert len(quiz["eq"]) == len(EQ_QUESTIONS)
    assert set(quiz["iq"][0]) == {"id", "text", "options"}
    assert len(quiz["eq_scale"]) == 5

    result = await api.client.post("/api/quiz/iq", json={"answers": GOOD_IQ_ANSWERS}, headers=headers)
    assert result.status_code == 200
    assert result.json() == {"level": 3, "label": "121+", "score": 12, "max_score": 12, "verified": True}
    profile = (await api.client.get("/api/me", headers=headers)).json()["profile"]
    assert (profile["iq_level"], profile["iq_verified"]) == (3, True)

    locked = await api.client.put("/api/me/levels", json={"iq_level": 1}, headers=headers)
    assert locked.status_code == 409
    still_editable = await api.client.put("/api/me/levels", json={"eq_level": 3}, headers=headers)
    assert still_editable.status_code == 200
    assert still_editable.json()["profile"]["eq_level"] == 3

    eq_result = await api.client.post("/api/quiz/eq", json={"answers": GOOD_EQ_ANSWERS}, headers=headers)
    assert eq_result.status_code == 200
    assert eq_result.json() == {"level": 3, "label": "Высокий", "score": 40, "max_score": 40, "verified": True}


async def test_quiz_rejects_incomplete_or_invalid_answers(api: Api) -> None:
    headers = headers_for(100)
    partial = await api.client.post("/api/quiz/iq", json={"answers": {"1": 1}}, headers=headers)
    assert partial.status_code == 422

    out_of_range = await api.client.post(
        "/api/quiz/iq",
        json={"answers": {**GOOD_IQ_ANSWERS, "1": 99}},
        headers=headers,
    )
    assert out_of_range.status_code == 422

    bad_eq = await api.client.post(
        "/api/quiz/eq",
        json={"answers": {**GOOD_EQ_ANSWERS, "1": 6}},
        headers=headers,
    )
    assert bad_eq.status_code == 422


async def test_feed_matching_and_distance(api: Api) -> None:
    # Я — парень, ищу девушку, клетка IQ=2 × EQ=2, Москва
    me = await complete_profile(
        api,
        1,
        username="me_user",
        first_name="Артём",
        gender="male",
        looking_for="female",
        goals=["romance", "friends"],
        interests=["Книги", "Наука", "Музыка"],
    )
    await api.client.put("/api/me/location", json={"lat": 55.7558, "lon": 37.6173}, headers=me)

    # B — девушка, ищет парней, та же клетка, 3 общих интереса, ~13 км от меня
    await complete_profile(
        api,
        2,
        username="bella",
        first_name="Белла",
        gender="female",
        looking_for="male",
        goals=["romance"],
        interests=["Книги", "Наука", "Музыка"],
    )
    b_headers = headers_for(2, username="bella")
    await api.client.put("/api/me/location", json={"lat": 55.8458, "lon": 37.7173}, headers=b_headers)

    # C — девушка из той же клетки, но цель только нетворкинг → не подходит
    await complete_profile(
        api,
        3,
        first_name="Вера",
        gender="female",
        looking_for="male",
        goals=["networking"],
    )
    # D — девушка из той же клетки, общая цель и интересы, без геолокации
    await complete_profile(
        api,
        4,
        first_name="Даша",
        gender="female",
        looking_for="male",
        goals=["friends"],
        interests=["Книги", "Наука", "Кулинария"],
    )
    # E — девушка, но другая клетка IQ×EQ → не подходит
    await complete_profile(
        api,
        5,
        first_name="Ева",
        gender="female",
        looking_for="male",
        iq_level=3,
        eq_level=3,
    )
    # F — парень, хотя клетка и цели совпадают → не подходит по гендерному фильтру
    await complete_profile(
        api,
        6,
        first_name="Фёдор",
        gender="male",
        looking_for="any",
        goals=["romance", "friends"],
    )

    feed = await api.client.get("/api/feed", headers=me)
    assert feed.status_code == 200
    items = feed.json()["items"]
    assert [item["id"] for item in items] == [2, 4]
    assert items[0]["shared_interests"] == ["Книги", "Наука", "Музыка"]
    assert items[0]["shared_goals"] == ["romance"]
    assert "username" not in items[0]
    assert "lat" not in items[0] and "lon" not in items[0]

    expected_b = rounded_distance_km(55.76, 37.62, 55.85, 37.72)
    assert items[0]["distance_km"] == expected_b
    assert expected_b is not None and 10 <= expected_b <= 20
    assert items[1]["distance_km"] is None

    # Лайк в одностороннем порядке
    like = await api.client.post("/api/feed/2/like", headers=me)
    assert like.status_code == 200
    assert like.json() == {"matched": False, "match": None}

    # B видит в ленте A (ближе) и F, отвечает взаимностью A
    feed_b = (await api.client.get("/api/feed", headers=b_headers)).json()["items"]
    assert [item["id"] for item in feed_b] == [1, 6]
    match = (await api.client.post("/api/feed/1/like", headers=b_headers)).json()
    assert match["matched"] is True
    info = match["match"]
    assert info["id"] == 1
    assert info["username"] == "me_user"
    assert info["telegram_link"] == "https://t.me/me_user"
    assert info["icebreaker"]
    assert info["shared_interests"] == ["Книги", "Наука", "Музыка"]

    my_matches = (await api.client.get("/api/matches", headers=me)).json()["items"]
    assert [item["id"] for item in my_matches] == [2]
    assert my_matches[0]["username"] == "bella"
    assert my_matches[0]["telegram_link"] == "https://t.me/bella"

    # A больше не видит B в ленте, D остаётся; пас убирает D из ленты
    assert [i["id"] for i in (await api.client.get("/api/feed", headers=me)).json()["items"]] == [4]
    passed = await api.client.post("/api/feed/4/pass", headers=me)
    assert passed.status_code == 200
    assert (await api.client.get("/api/feed", headers=me)).json()["items"] == []

    # Нельзя лайкнуть себя, несуществующего или неполный профиль
    assert (await api.client.post("/api/feed/1/like", headers=me)).status_code == 404
    assert (await api.client.post("/api/feed/999/like", headers=me)).status_code == 404
    # D лайкает A — взаимности нет, потому что A её пропустил
    not_mutual = (await api.client.post("/api/feed/1/like", headers=headers_for(4))).json()
    assert not_mutual == {"matched": False, "match": None}


async def test_match_without_username_uses_telegram_user_link(api: Api) -> None:
    a = await complete_profile(api, 1, username="alpha", gender="male", looking_for="female", goals=["friends"])
    await complete_profile(
        api, 2, username=None, first_name="Без ника", gender="female", looking_for="male", goals=["friends"]
    )
    b = headers_for(2, username=None, first_name="Без ника")

    await api.client.post("/api/feed/2/like", headers=a)
    result = (await api.client.post("/api/feed/1/like", headers=b)).json()
    assert result["matched"] is True
    assert result["match"]["username"] == "alpha"
    assert result["match"]["telegram_link"] == "https://t.me/alpha"

    # Со стороны A в мэтче — пользователь без @username
    my_matches = (await api.client.get("/api/matches", headers=a)).json()["items"]
    assert my_matches[0]["username"] is None
    assert my_matches[0]["telegram_link"] == "tg://user?id=2"


async def test_location_is_rounded_stored_privately_and_can_be_removed(api: Api) -> None:
    me = await complete_profile(
        api, 1, username="me", first_name="Ян", gender="male", looking_for="any", goals=["friends"]
    )
    other = await complete_profile(
        api, 2, username="peer", first_name="Пир", gender="female", looking_for="any", goals=["friends"]
    )

    saved = await api.client.put("/api/me/location", json={"lat": 55.755826, "lon": 37.617299}, headers=me)
    assert saved.status_code == 200
    assert saved.json()["profile"]["has_location"] is True
    assert "lat" not in saved.json()["profile"]

    # Проверяем, что в БД лежат округлённые координаты, а не точный адрес
    async with api.app.state.sessionmaker() as session:  # type: ignore[attr-defined]
        row = await session.get(User, 1)
        assert row is not None
        assert (row.lat, row.lon) == (55.76, 37.62)

    wrong = await api.client.put("/api/me/location", json={"lat": 200, "lon": 37.6}, headers=me)
    assert wrong.status_code == 422

    # У соседа геолокации нет — расстояние null, но сам он в ленте
    feed = (await api.client.get("/api/feed", headers=other)).json()["items"]
    assert feed[0]["distance_km"] is None

    removed = await api.client.delete("/api/me/location", headers=me)
    assert removed.status_code == 200
    assert removed.json()["profile"]["has_location"] is False


async def test_unauthorized_cannot_access_quiz_or_feed(api: Api) -> None:
    assert (await api.client.get("/api/quiz")).status_code == 401
    assert (await api.client.get("/api/feed")).status_code == 401
    assert (await api.client.post("/api/feed/1/like")).status_code == 401
    assert (await api.client.get("/api/matches")).status_code == 401


async def test_telegram_webhook_disabled_by_default(api: Api) -> None:
    response = await api.client.post("/telegram/webhook", json={"update_id": 1})
    assert response.status_code == 404


async def test_hide_distance_privacy_toggle(api: Api) -> None:
    a = await complete_profile(
        api, 1, username="alpha", first_name="Альфа", gender="male", looking_for="any", goals=["friends"]
    )
    b = await complete_profile(
        api, 2, username="beta", first_name="Бета", gender="female", looking_for="any", goals=["friends"]
    )
    await api.client.put("/api/me/location", json={"lat": 55.7558, "lon": 37.6173}, headers=a)
    await api.client.put("/api/me/location", json={"lat": 55.8458, "lon": 37.7173}, headers=b)

    assert (await api.client.get("/api/feed", headers=a)).json()["items"][0]["distance_km"] is not None

    res = await api.client.put("/api/me/privacy", json={"hide_distance": True}, headers=a)
    assert res.status_code == 200
    assert res.json()["profile"]["hide_distance"] is True

    # A скрыл расстояние: ни он сам, ни B не видят distance_km друг для друга
    assert (await api.client.get("/api/feed", headers=a)).json()["items"][0]["distance_km"] is None
    assert (await api.client.get("/api/feed", headers=b)).json()["items"][0]["distance_km"] is None

    res = await api.client.put("/api/me/privacy", json={"hide_distance": False}, headers=a)
    assert res.json()["profile"]["hide_distance"] is False
    assert (await api.client.get("/api/feed", headers=b)).json()["items"][0]["distance_km"] is not None


async def test_geo_search_returns_places_and_validates(api: Api, monkeypatch: pytest.MonkeyPatch) -> None:
    from iqeq_api.geocode import GeoPlace

    async def fake_search(query: str, limit: int = 5) -> list[GeoPlace]:
        return [GeoPlace(label="Шереметьево, Москва, Россия", lat=55.97, lon=37.41)]

    monkeypatch.setattr("iqeq_api.routes.search_places", fake_search)
    headers = headers_for(1)
    r = await api.client.get("/api/geo/search", params={"q": "Шереметьево"}, headers=headers)
    assert r.status_code == 200
    assert r.json()["items"][0] == {"label": "Шереметьево, Москва, Россия", "lat": 55.97, "lon": 37.41}

    assert (await api.client.get("/api/geo/search", params={"q": "a"}, headers=headers)).status_code == 422
    assert (await api.client.get("/api/geo/search", params={"q": "Шереметьево"})).status_code == 401


async def test_geo_search_handles_upstream_failure(api: Api, monkeypatch: pytest.MonkeyPatch) -> None:
    async def broken_search(query: str, limit: int = 5) -> list[object]:
        raise RuntimeError("nominatim down")

    monkeypatch.setattr("iqeq_api.routes.search_places", broken_search)
    r = await api.client.get("/api/geo/search", params={"q": "Шереметьево"}, headers=headers_for(1))
    assert r.status_code == 502


async def test_photo_upload_signed_url_limit_and_delete(api: Api) -> None:
    headers = await complete_profile(
        api, 1, username="alpha", first_name="Альфа", gender="male", looking_for="female", goals=["friends"]
    )
    jpeg = b"\xff\xd8\xff\xe0" + b"fake-jpeg-data" * 4
    r = await api.client.post("/api/me/photos", files={"file": ("photo.jpg", jpeg, "image/jpeg")}, headers=headers)
    assert r.status_code == 200, r.text
    profile = r.json()["profile"]
    assert len(profile["photos"]) == 1
    photo_id = profile["photos"][0]["id"]
    url = profile["photos"][0]["url"]
    assert url.startswith(f"/api/photos/{photo_id}?s=")

    # подписанная ссылка работает без заголовков авторизации; без подписи — 403
    img = await api.client.get(url)
    assert img.status_code == 200
    assert img.content == jpeg
    assert (await api.client.get(f"/api/photos/{photo_id}")).status_code == 403
    assert (await api.client.get(f"/api/photos/{photo_id}?s=bad")).status_code == 403

    # в ленте другого пользователя есть photo_url
    other = await complete_profile(
        api, 2, username="beta", first_name="Бета", gender="female", looking_for="male", goals=["friends"]
    )
    feed = (await api.client.get("/api/feed", headers=other)).json()["items"]
    assert feed[0]["photo_url"] == url

    # не изображение
    png = b"\x89PNG\r\n\x1a\n" + b"x" * 20
    bad = await api.client.post(
        "/api/me/photos", files={"file": ("note.txt", b"hello world", "text/plain")}, headers=headers
    )
    assert bad.status_code == 415
    fake = await api.client.post(
        "/api/me/photos", files={"file": ("note.jpg", b"not really a jpeg", "image/jpeg")}, headers=headers
    )
    assert fake.status_code == 415

    # максимум 3 фото
    for _ in range(2):
        rr = await api.client.post("/api/me/photos", files={"file": ("p.png", png, "image/png")}, headers=headers)
        assert rr.status_code == 200
    too_many = await api.client.post("/api/me/photos", files={"file": ("p.png", png, "image/png")}, headers=headers)
    assert too_many.status_code == 409

    # удаление своего фото; чужое удалить нельзя
    photos = (await api.client.get("/api/me", headers=headers)).json()["profile"]["photos"]
    assert len(photos) == 3
    d = await api.client.delete(f"/api/me/photos/{photo_id}", headers=headers)
    assert d.status_code == 200
    assert len(d.json()["profile"]["photos"]) == 2
    assert (await api.client.get(url)).status_code == 404
    assert (await api.client.delete(f"/api/me/photos/{photos[1]['id']}", headers=other)).status_code == 404


async def test_feedback_saved_and_rate_limited(api: Api) -> None:
    headers = headers_for(1, username="tester")
    short = await api.client.post("/api/feedback", json={"text": "ок"}, headers=headers)
    assert short.status_code == 422
    no_auth = await api.client.post("/api/feedback", json={"text": "Добавьте фото в анкету"})
    assert no_auth.status_code == 401

    ok = await api.client.post(
        "/api/feedback",
        json={"text": "Добавьте фото в анкету", "category": "idea"},
        headers=headers,
    )
    assert ok.status_code == 200
    assert ok.json() == {"ok": True}

    spam = await api.client.post("/api/feedback", json={"text": "И ещё раз"}, headers=headers)
    assert spam.status_code == 429

    bad_category = await api.client.post(
        "/api/feedback",
        json={"text": "Проверка категории", "category": "hack"},
        headers=headers,
    )
    assert bad_category.status_code == 422

    async with api.app.state.sessionmaker() as session:  # type: ignore[attr-defined]
        items = list(await session.scalars(select(Feedback)))
    assert [(item.text, item.category, item.digested_at) for item in items] == [
        ("Добавьте фото в анкету", "idea", None)
    ]
