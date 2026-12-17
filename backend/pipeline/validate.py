"""Parses one raw CSV row and applies the exclusion rules."""
import re
from datetime import datetime

import config
from pipeline.features import day_info, haversine_km, speed_kmh, time_of_day

RAW_HEADER = [
    "id", "vendor_id", "pickup_datetime", "dropoff_datetime", "passenger_count",
    "pickup_longitude", "pickup_latitude", "dropoff_longitude",
    "dropoff_latitude", "store_and_fwd_flag", "trip_duration",
]

TIMESTAMP = re.compile(r"\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}")


def parse_timestamp(text):
    """Returns a datetime, or None for bad formats and impossible dates."""
    if not TIMESTAMP.fullmatch(text):
        return None
    try:
        return datetime.strptime(text, "%Y-%m-%d %H:%M:%S")
    except ValueError:
        return None


def _to_int(text):
    try:
        return int(text)
    except ValueError:
        return None


def _to_float(text):
    try:
        return float(text)
    except ValueError:
        return float("nan")  # fails every range check


def _inside_nyc(lat, lng):
    box = config.NYC
    return (box["min_lat"] <= lat <= box["max_lat"]
            and box["min_lng"] <= lng <= box["max_lng"])


def validate(fields):
    """Returns (trip, flags, None) to keep a row, or (None, [], reason)."""
    def reject(reason):
        return None, [], reason

    if len(fields) != len(RAW_HEADER):
        return reject("wrong_column_count")
    values = [value.strip() for value in fields]
    if "" in values:
        return reject("missing_value")

    (trip_id, vendor, pickup_text, dropoff_text, passengers,
     p_lng, p_lat, d_lng, d_lat, flag, duration) = values

    vendor_id = _to_int(vendor)
    if vendor_id not in (1, 2):
        return reject("invalid_vendor")

    pickup = parse_timestamp(pickup_text)
    dropoff = parse_timestamp(dropoff_text)
    if pickup is None or dropoff is None:
        return reject("invalid_timestamp")
    if dropoff <= pickup:
        return reject("dropoff_not_after_pickup")

    count = _to_int(passengers)
    if count is None or not config.MIN_PASSENGERS <= count <= config.MAX_PASSENGERS:
        return reject("invalid_passenger_count")

    pickup_lng, pickup_lat, dropoff_lng, dropoff_lat = map(
        _to_float, (p_lng, p_lat, d_lng, d_lat))
    if not (_inside_nyc(pickup_lat, pickup_lng)
            and _inside_nyc(dropoff_lat, dropoff_lng)):
        return reject("coordinates_outside_nyc")

    if flag not in ("Y", "N"):
        return reject("invalid_store_flag")

    duration_s = _to_int(duration)
    if duration_s is None:
        return reject("invalid_duration")
    if duration_s < config.MIN_DURATION_S:
        return reject("duration_too_short")
    if duration_s > config.MAX_DURATION_S:
        return reject("duration_too_long")

    distance = haversine_km(pickup_lat, pickup_lng, dropoff_lat, dropoff_lng)
    if distance < config.MIN_DISTANCE_KM:
        return reject("no_movement")
    speed = speed_kmh(distance, duration_s)
    if speed > config.MAX_SPEED_KMH:
        return reject("impossible_speed")

    # Kept, but worth a second look
    flags = []
    if speed > config.FAST_KMH:
        flags.append("very_fast")
    if speed < config.SLOW_KMH:
        flags.append("very_slow")
    if distance > config.LONG_KM:
        flags.append("very_long")
    elapsed = (dropoff - pickup).total_seconds()
    if abs(elapsed - duration_s) > config.DURATION_MISMATCH_S:
        flags.append("duration_mismatch")

    day, weekend = day_info(pickup)
    trip = {
        "trip_id": trip_id,
        "vendor_id": vendor_id,
        "pickup_datetime": pickup_text,
        "dropoff_datetime": dropoff_text,
        "passenger_count": count,
        "pickup_longitude": f"{pickup_lng:.6f}",
        "pickup_latitude": f"{pickup_lat:.6f}",
        "dropoff_longitude": f"{dropoff_lng:.6f}",
        "dropoff_latitude": f"{dropoff_lat:.6f}",
        "store_and_fwd": "true" if flag == "Y" else "false",
        "trip_duration": duration_s,
        "distance_km": f"{distance:.3f}",
        "speed_kmh": f"{speed:.2f}",
        "pickup_hour": pickup.hour,
        "day_of_week": day,
        "time_of_day": time_of_day(pickup.hour),
        "is_weekend": "true" if weekend else "false",
    }
    return trip, flags, None
