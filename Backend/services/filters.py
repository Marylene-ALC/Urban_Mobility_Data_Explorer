"""Turns query-string filters into a parameterised WHERE clause.

User input only ever travels as a parameter, never inside the SQL text.
"""
import re
from datetime import date, timedelta
from math import isfinite


class BadRequest(Exception):
    pass


NUMBER_FILTERS = {
    "hourFrom": "t.pickup_hour >= %s",
    "hourTo": "t.pickup_hour <= %s",
    "minDistance": "t.distance_km >= %s",
    "maxDistance": "t.distance_km <= %s",
    "minDuration": "t.trip_duration >= 60 * %s",  # the user enters minutes
    "maxDuration": "t.trip_duration <= 60 * %s",
    "passengers": "t.passenger_count = %s",
    "vendor": "t.vendor_id = %s",
    "zone": "t.pickup_zone_id = %s",
}


def build_where(query):
    clauses, params = [], []

    for name, sql in NUMBER_FILTERS.items():
        text = query.get(name, "")
        if text == "":
            continue
        try:
            value = float(text)
        except ValueError:
            value = -1
        if not isfinite(value) or not 0 <= value <= 1e6:
            raise BadRequest(f"{name} must be a positive number")
        clauses.append(sql)
        params.append(int(value) if value.is_integer() else value)

    for name, sql in (("startDate", "t.pickup_datetime >= %s"),
                      ("endDate", "t.pickup_datetime < %s")):
        text = query.get(name, "")
        if not text:
            continue
        try:
            if not re.fullmatch(r"\d{4}-\d{2}-\d{2}", text):
                raise ValueError
            day = date.fromisoformat(text)
            if name == "endDate":
                day += timedelta(days=1)  # include the whole day
        except (ValueError, OverflowError):
            raise BadRequest(f"{name} must be a real date, YYYY-MM-DD") from None
        clauses.append(sql)
        params.append(day.isoformat())

    if query.get("excludeSuspicious") == "true":
        clauses.append("t.suspicious_reason IS NULL")

    return (f"WHERE {' AND '.join(clauses)}" if clauses else ""), params
