from __future__ import annotations

from datetime import UTC, datetime, timedelta
from types import SimpleNamespace

from iqeq_api.db import Feedback
from iqeq_api.feedback_digest import build_feedback_digest, detect_themes


def make_feedback(item_id: int, text: str, category: str = "other", minutes: int = 0) -> Feedback:
    return Feedback(
        id=item_id,
        user_id=1,
        category=category,
        text=text,
        created_at=datetime(2026, 12, 29, 12, 0, tzinfo=UTC) + timedelta(minutes=minutes),
    )


def test_detect_themes() -> None:
    themes = detect_themes("Добавьте фото в анкету и поправьте фильтр по городу")
    assert "Фото в анкете" in themes
    assert "Геолокация и расстояние" in themes
    assert "Лента и подбор" in themes


def test_build_feedback_digest_counts_categories_and_themes() -> None:
    items = [
        make_feedback(1, "Добавьте фото в анкету", "idea", minutes=1),
        make_feedback(2, "Хочу загрузить фотку, иначе сложно выбрать", "idea", minutes=2),
        make_feedback(3, "Лента висит и не работает после теста", "bug", minutes=3),
        make_feedback(4, "В целом классно, спасибо", "review", minutes=4),
    ]
    authors = {1: SimpleNamespace(display_name="Марк", username="jamurai")}
    digest = build_feedback_digest(items, authors)  # type: ignore[arg-type]

    assert "новых: 4" in digest
    assert "Идея — 2" in digest
    assert "Проблема — 1" in digest
    assert "Отзыв — 1" in digest
    assert "Фото в анкете — 2" in digest
    assert "Ошибки и баги — 1" in digest
    assert "Марк (@jamurai)" in digest
    assert "Добавьте фото в анкету" in digest
    # новые сообщения идут первыми
    assert digest.index("В целом классно") < digest.index("Добавьте фото в анкету")


def test_build_feedback_digest_escapes_html() -> None:
    items = [make_feedback(1, "Хочу <b>жирный</b> текст в анкете", "idea")]
    digest = build_feedback_digest(items)
    assert "&lt;b&gt;жирный&lt;/b&gt;" in digest
    assert "новых: 1" in digest
