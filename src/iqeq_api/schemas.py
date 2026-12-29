from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, Field, field_validator, model_validator

from .catalog import INTERESTS


class PhotoOut(BaseModel):
    id: int
    url: str


class ProfileOut(BaseModel):
    id: int
    username: str | None
    display_name: str
    age: int | None
    city: str | None
    gender: str | None
    looking_for: str
    goals: list[str]
    interests: list[str]
    bio: str
    iq_level: int | None
    eq_level: int | None
    iq_verified: bool
    eq_verified: bool
    has_location: bool
    hide_distance: bool
    photos: list[PhotoOut] = Field(default_factory=list)
    profile_complete: bool


class PrivacyUpdate(BaseModel):
    hide_distance: bool


class ProfileEnvelope(BaseModel):
    profile: ProfileOut | None


class ProfileUpdate(BaseModel):
    display_name: str = Field(min_length=2, max_length=32)
    age: int = Field(ge=18, le=99)
    city: str = Field(min_length=2, max_length=60)
    gender: Literal["male", "female"]
    looking_for: Literal["male", "female", "any"] = "any"
    goals: list[Literal["romance", "friends", "networking"]] = Field(min_length=1, max_length=3)
    interests: list[str] = Field(min_length=3, max_length=8)
    bio: str = Field(default="", max_length=300)

    @field_validator("display_name", "city")
    @classmethod
    def _clean_required(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 2:
            raise ValueError("слишком короткое значение")
        return value

    @field_validator("bio")
    @classmethod
    def _clean_bio(cls, value: str) -> str:
        return value.strip()

    @field_validator("goals")
    @classmethod
    def _unique_goals(cls, value: list[str]) -> list[str]:
        return list(dict.fromkeys(value))

    @field_validator("interests")
    @classmethod
    def _valid_interests(cls, value: list[str]) -> list[str]:
        unique = list(dict.fromkeys(value))
        unknown = [item for item in unique if item not in INTERESTS]
        if unknown:
            raise ValueError(f"неизвестные интересы: {', '.join(unknown)}")
        return unique


class LevelsUpdate(BaseModel):
    iq_level: int | None = Field(default=None, ge=1, le=3)
    eq_level: int | None = Field(default=None, ge=1, le=3)

    @model_validator(mode="after")
    def _at_least_one(self) -> LevelsUpdate:
        if self.iq_level is None and self.eq_level is None:
            raise ValueError("укажи хотя бы один уровень")
        return self


class LocationIn(BaseModel):
    lat: float = Field(ge=-90, le=90)
    lon: float = Field(ge=-180, le=180)


class GeoPlaceOut(BaseModel):
    label: str
    lat: float
    lon: float


class GeoSuggestOut(BaseModel):
    items: list[GeoPlaceOut]


class FeedbackIn(BaseModel):
    text: str = Field(min_length=5, max_length=1000)
    category: Literal["idea", "bug", "review", "other"] = "other"

    @field_validator("text")
    @classmethod
    def _clean_text(cls, value: str) -> str:
        value = value.strip()
        if len(value) < 5:
            raise ValueError("слишком короткое сообщение")
        return value


class FeedbackOut(BaseModel):
    ok: bool = True


class IqQuestionOut(BaseModel):
    id: int
    text: str
    options: list[str]


class EqQuestionOut(BaseModel):
    id: int
    text: str


class QuizOut(BaseModel):
    iq: list[IqQuestionOut]
    eq: list[EqQuestionOut]
    eq_scale: list[str]


class AnswersIn(BaseModel):
    answers: dict[int, int] = Field(min_length=1)


class QuizResultOut(BaseModel):
    level: int
    label: str
    score: int
    max_score: int
    verified: bool


class PersonCardOut(BaseModel):
    id: int
    display_name: str
    age: int
    city: str
    goals: list[str]
    interests: list[str]
    shared_interests: list[str]
    shared_goals: list[str]
    bio: str
    iq_level: int
    eq_level: int
    iq_verified: bool
    eq_verified: bool
    distance_km: float | None
    photo_url: str | None = None


class FeedOut(BaseModel):
    items: list[PersonCardOut]


class MatchOut(PersonCardOut):
    username: str | None
    telegram_link: str
    icebreaker: str
    matched_at: datetime


class MatchesOut(BaseModel):
    items: list[MatchOut]


class DecisionOut(BaseModel):
    matched: bool
    match: MatchOut | None = None


class MetaOut(BaseModel):
    goals: dict[str, str]
    interests: list[str]
    genders: dict[str, str]
    looking_for: dict[str, str]
    iq_levels: dict[int, str]
    eq_levels: dict[int, str]
