from __future__ import annotations

import pytest

from iqeq_api.geo import haversine_km, round_coords, rounded_distance_km
from iqeq_api.quiz import (
    EQ_QUESTIONS,
    IQ_QUESTIONS,
    eq_level_for,
    iq_level_for,
    score_eq,
    score_iq,
)


def test_iq_all_correct_is_level_3() -> None:
    answers = {q.id: q.correct for q in IQ_QUESTIONS}
    score, total = score_iq(answers)
    assert (score, total) == (len(IQ_QUESTIONS), len(IQ_QUESTIONS))
    assert iq_level_for(score, total) == 3


def test_iq_all_wrong_is_level_1() -> None:
    answers = {q.id: (q.correct + 1) % len(q.options) for q in IQ_QUESTIONS}
    score, total = score_iq(answers)
    assert score == 0
    assert iq_level_for(score, total) == 1


def test_iq_level_thresholds() -> None:
    assert iq_level_for(4, 12) == 1
    assert iq_level_for(5, 12) == 2
    assert iq_level_for(8, 12) == 2
    assert iq_level_for(9, 12) == 3


def test_eq_extremes() -> None:
    high = {q.id: (1 if q.reverse else 5) for q in EQ_QUESTIONS}
    low = {q.id: (5 if q.reverse else 1) for q in EQ_QUESTIONS}
    high_score, high_max = score_eq(high)
    low_score, low_max = score_eq(low)
    assert (high_score, high_max) == (40, 40)
    assert (low_score, low_max) == (8, 40)
    assert eq_level_for(high_score) == 3
    assert eq_level_for(low_score) == 1


def test_eq_level_thresholds() -> None:
    assert eq_level_for(20) == 1
    assert eq_level_for(21) == 2
    assert eq_level_for(30) == 2
    assert eq_level_for(31) == 3


def test_round_coords_hides_precise_address() -> None:
    assert round_coords(55.755826, 37.617299) == (55.76, 37.62)


def test_haversine_moscow_spb() -> None:
    # Москва — Санкт-Петербург по прямой ≈ 634 км
    distance = haversine_km(55.7558, 37.6173, 59.9343, 30.3351)
    assert 625 < distance < 645


@pytest.mark.parametrize(
    ("lat2", "expected_range"),
    [
        (55.76, (0.0, 0.5)),  # тот же район
        (55.80, (1.0, 10.0)),
    ],
)
def test_rounded_distance_is_coarse(lat2: float, expected_range: tuple[float, float]) -> None:
    distance = rounded_distance_km(55.76, 37.62, lat2, 37.62)
    assert distance is not None
    assert expected_range[0] <= distance <= expected_range[1]


def test_rounded_distance_buckets() -> None:
    assert rounded_distance_km(55.76, 37.62, 55.76, 37.62) == 0.0
    # ~55.6 км → округляется до 55
    assert rounded_distance_km(55.76, 37.62, 56.26, 37.62) == 55.0
    # ~556 км → округляется до 560
    assert rounded_distance_km(55.76, 37.62, 60.76, 37.62) == 560.0


def test_rounded_distance_none_without_location() -> None:
    assert rounded_distance_km(None, 37.62, 55.76, 37.62) is None
    assert rounded_distance_km(55.76, 37.62, 55.76, None) is None
