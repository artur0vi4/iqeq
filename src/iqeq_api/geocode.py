from __future__ import annotations

import logging
import time
from dataclasses import dataclass

import httpx

logger = logging.getLogger("iqeq_api.geocode")

NOMINATIM_URL = "https://nominatim.openstreetmap.org/search"
# Политика Nominatim требует осмысленный User-Agent.
USER_AGENT = "IQEQ/3.0 (Telegram Mini App; bot @iqeqmarkbot)"

_CACHE_TTL = 3600.0
_MAX_CACHE = 500
_cache: dict[str, tuple[float, list[GeoPlace]]] = {}


@dataclass(frozen=True)
class GeoPlace:
    label: str
    lat: float
    lon: float


def _short_label(item: dict[str, object]) -> str:
    name = str(item.get("name") or "").strip()
    display = str(item.get("display_name") or "").strip()
    if display:
        parts = [part.strip() for part in display.split(",") if part.strip()]
        short = ", ".join(parts[:3])
        return short or name or display
    return name


async def search_places(query: str, limit: int = 5) -> list[GeoPlace]:
    """Ищет место по адресу через OpenStreetMap Nominatim (с кэшем на час)."""
    key = " ".join(query.lower().split())
    now = time.monotonic()
    cached = _cache.get(key)
    if cached and now - cached[0] < _CACHE_TTL:
        return cached[1]

    params = {
        "format": "jsonv2",
        "limit": str(limit),
        "accept-language": "ru",
        "q": key,
    }
    async with httpx.AsyncClient(timeout=8.0, headers={"User-Agent": USER_AGENT}) as client:
        response = await client.get(NOMINATIM_URL, params=params)
        response.raise_for_status()
        data = response.json()

    places: list[GeoPlace] = []
    for item in data if isinstance(data, list) else []:
        if not isinstance(item, dict):
            continue
        try:
            lat = float(item["lat"])
            lon = float(item["lon"])
        except (KeyError, TypeError, ValueError):
            continue
        label = _short_label(item)
        if label:
            places.append(GeoPlace(label=label, lat=lat, lon=lon))

    if len(_cache) >= _MAX_CACHE:
        _cache.clear()
    _cache[key] = (now, places)
    return places
