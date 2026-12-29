from __future__ import annotations

import math

EARTH_RADIUS_KM = 6371.0


def round_coords(lat: float, lon: float) -> tuple[float, float]:
    """Округляет координаты примерно до 1 км, чтобы не хранить точный адрес."""
    return round(lat, 2), round(lon, 2)


def haversine_km(lat1: float, lon1: float, lat2: float, lon2: float) -> float:
    phi1, phi2 = math.radians(lat1), math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lon2 - lon1)
    a = math.sin(d_phi / 2) ** 2 + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    return 2 * EARTH_RADIUS_KM * math.asin(math.sqrt(a))


def rounded_distance_km(
    lat1: float | None,
    lon1: float | None,
    lat2: float | None,
    lon2: float | None,
) -> float | None:
    """Приблизительное расстояние для показа пользователю.

    Точность намеренно загрублена: до 10 км — с шагом 1 км,
    до 100 км — с шагом 5 км, дальше — с шагом 10 км.
    """
    if lat1 is None or lon1 is None or lat2 is None or lon2 is None:
        return None
    distance = haversine_km(lat1, lon1, lat2, lon2)
    if distance < 1:
        return round(distance, 1)
    if distance < 10:
        return float(round(distance))
    if distance < 100:
        return float(round(distance / 5) * 5)
    return float(round(distance / 10) * 10)
