"""Turns coordinates into grid zones and gives each a readable label."""
from math import floor

from config import ZONE_SIZE_DEG
from pipeline.features import haversine_km

LANDMARKS = [
    ("Times Square", 40.758, -73.9855), ("Grand Central", 40.7527, -73.9772),
    ("Penn Station", 40.7506, -73.9935), ("Central Park", 40.7812, -73.9665),
    ("Union Square", 40.7359, -73.9911), ("Wall Street", 40.7074, -74.0113),
    ("SoHo", 40.7233, -74.003), ("Upper East Side", 40.7736, -73.9566),
    ("Upper West Side", 40.787, -73.9754), ("Harlem", 40.8116, -73.9465),
    ("Williamsburg", 40.7081, -73.9571), ("Downtown Brooklyn", 40.6928, -73.9903),
    ("LaGuardia Airport", 40.7733, -73.8721), ("JFK Airport", 40.6446, -73.7822),
]


def zone_centre(lat, lng):
    """Centre of the grid cell containing a point."""
    def snap(value):
        return round((floor(value / ZONE_SIZE_DEG) + 0.5) * ZONE_SIZE_DEG, 4)
    return snap(lat), snap(lng)


def zone_label(lat, lng):
    """'Near X' when a landmark is within 1.5 km, otherwise coordinates."""
    best, best_km = None, 1.5
    for name, l_lat, l_lng in LANDMARKS:
        km = haversine_km(lat, lng, l_lat, l_lng)
        if km < best_km:
            best, best_km = name, km
    coords = f"{lat:.3f}, {lng:.3f}"
    return f"Near {best} ({coords})" if best else coords
