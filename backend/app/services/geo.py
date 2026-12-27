from __future__ import annotations

import math

# Deterministic city-center reference coordinates matching the 6 dataset cities.
CITY_CENTERS: dict[str, tuple[float, float]] = {
    "bengaluru": (12.9716, 77.5946),
    "bangalore": (12.9716, 77.5946),
    "mumbai": (19.0760, 72.8777),
    "delhi": (28.6139, 77.2090),
    "new delhi": (28.6139, 77.2090),
    "hyderabad": (17.3850, 78.4867),
    "chennai": (13.0827, 80.2707),
    "pune": (18.5204, 73.8567),
}

DEFAULT_COORDS = (19.0760, 72.8777)

# Deterministic travel-time formula parameters:
#   distance_km = haversine_km(user_lat, user_lng, rest_lat, rest_lng)
#   travel_minutes = clamp(round(5 + distance_km * 2.5), min=5, max=60)
#   delivery_eta_minutes = dish_prep_minutes + travel_minutes
BASE_DISPATCH_MINUTES = 5
MINUTES_PER_KM = 2.5
MIN_TRAVEL_MINUTES = 5
MAX_TRAVEL_MINUTES = 60


def get_user_coordinates(city: str | None, lat: float | None = None, lng: float | None = None) -> tuple[float, float]:
    if lat is not None and lng is not None:
        return (float(lat), float(lng))
    key = (city or "").strip().lower()
    return CITY_CENTERS.get(key, DEFAULT_COORDS)


def haversine_km(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    earth_radius_km = 6371.0
    phi1 = math.radians(lat1)
    phi2 = math.radians(lat2)
    d_phi = math.radians(lat2 - lat1)
    d_lambda = math.radians(lng2 - lng1)

    a = (
        math.sin(d_phi / 2) ** 2
        + math.cos(phi1) * math.cos(phi2) * math.sin(d_lambda / 2) ** 2
    )
    c = 2 * math.atan2(math.sqrt(a), math.sqrt(1 - a))
    return round(earth_radius_km * c, 2)


def calculate_travel_minutes(distance_km: float) -> int:
    raw = BASE_DISPATCH_MINUTES + distance_km * MINUTES_PER_KM
    return int(max(MIN_TRAVEL_MINUTES, min(MAX_TRAVEL_MINUTES, round(raw))))


def calculate_delivery_eta(prep_minutes: int, user_lat: float, user_lng: float, rest_lat: float, rest_lng: float) -> tuple[float, int, int]:
    distance_km = haversine_km(user_lat, user_lng, rest_lat, rest_lng)
    travel_minutes = calculate_travel_minutes(distance_km)
    eta = int(max(1, prep_minutes)) + travel_minutes
    return distance_km, travel_minutes, eta
