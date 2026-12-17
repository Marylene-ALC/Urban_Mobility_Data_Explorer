"""Derived features. Pure functions, so they are easy to test."""
from math import asin, cos, radians, sin, sqrt

EARTH_RADIUS_KM = 6371


def haversine_km(lat1, lng1, lat2, lng2):
    """Feature 1: straight-line distance.

    The dataset has no distance column. Road distance is longer, so distance
    and speed are both lower-bound estimates.
    """
    d_lat = radians(lat2 - lat1)
    d_lng = radians(lng2 - lng1)
    a = (sin(d_lat / 2) ** 2
         + cos(radians(lat1)) * cos(radians(lat2)) * sin(d_lng / 2) ** 2)
    return 2 * EARTH_RADIUS_KM * asin(sqrt(a))


def speed_kmh(distance_km, duration_s):
    """Feature 2: average speed, a proxy for congestion."""
    return distance_km / (duration_s / 3600)


def time_of_day(hour):
    """Feature 3: named part of the day."""
    if 6 <= hour < 10:
        return "morning_rush"
    if 10 <= hour < 16:
        return "midday"
    if 16 <= hour < 20:
        return "evening_rush"
    return "night"


def day_info(moment):
    """Feature 4: (day of week with 0 = Sunday, is it a weekend)."""
    day = (moment.weekday() + 1) % 7
    return day, day in (0, 6)
