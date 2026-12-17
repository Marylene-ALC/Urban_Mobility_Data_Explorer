"""Cleaning pipeline: data/raw/train.csv -> data/processed/trips_clean.csv

Pass 1: validate, de-duplicate, derive features, feed the anomaly detector.
Pass 2: mark anomalies (the detector needs every trip before it can judge).
Every excluded or flagged row goes to logs/excluded_records.log.

Run from backend/:  python -m pipeline.clean_data
"""
import csv
import sys

import config
from algorithms.outlier_detector import OutlierDetector
from pipeline.features import haversine_km, speed_kmh
from pipeline.validate import RAW_HEADER, validate

TRIP_COLUMNS = [
    "trip_id", "vendor_id", "pickup_datetime", "dropoff_datetime",
    "passenger_count", "pickup_longitude", "pickup_latitude",
    "dropoff_longitude", "dropoff_latitude", "store_and_fwd", "trip_duration",
    "distance_km", "speed_kmh", "pickup_hour", "day_of_week", "time_of_day",
    "is_weekend", "suspicious_reason",
]

# Values written next to each reason, so a log entry can be checked at a glance
LOG_VALUES = [
    "duration_s", "distance_km", "speed_kmh", "passengers",
    "pickup_lat", "pickup_lng", "dropoff_lat", "dropoff_lng",
]


def measurements(fields):
    """Log values taken from a raw row. Anything unreadable is left blank."""
    values = dict.fromkeys(LOG_VALUES, "")
    if len(fields) != len(RAW_HEADER):
        return list(values.values())
    raw = dict(zip(RAW_HEADER, (f.strip() for f in fields)))
    values.update(
        duration_s=raw["trip_duration"], passengers=raw["passenger_count"],
        pickup_lat=raw["pickup_latitude"], pickup_lng=raw["pickup_longitude"],
        dropoff_lat=raw["dropoff_latitude"], dropoff_lng=raw["dropoff_longitude"],
    )
    try:
        distance = haversine_km(*(float(values[k]) for k in LOG_VALUES[4:]))
        values["distance_km"] = f"{distance:.3f}"
        values["speed_kmh"] = f"{speed_kmh(distance, float(values['duration_s'])):.2f}"
    except (ValueError, ZeroDivisionError):
        pass
    return list(values.values())


def main():
    if not config.RAW_CSV.exists():
        sys.exit(f"Dataset not found. Unzip train.zip so this file exists: {config.RAW_CSV}")

    detector = OutlierDetector(threshold=config.ROBUST_Z)
    seen_ids, seen_trips = set(), set()  # seen_trips: same trip, two ids
    counts = {"read": 0, "kept": 0, "excluded": 0, "flagged": 0}
    reasons = {}

    def tally(reason):
        reasons[reason] = reasons.get(reason, 0) + 1

    with open(config.LOG_FILE, "w", newline="", encoding="utf-8") as log_file:
        log = csv.writer(log_file)
        log.writerow(["line", "trip_id", "action", "reason"] + LOG_VALUES)

        # Pass 1: rows are streamed, so the file is never fully in memory
        with open(config.RAW_CSV, newline="", encoding="utf-8-sig") as raw, \
                open(config.STAGED_CSV, "w", newline="", encoding="utf-8") as staged_file:
            reader = csv.reader(raw)
            header = [name.strip() for name in next(reader, [])]
            if header != RAW_HEADER:
                sys.exit(f"Unexpected header. Expected: {','.join(RAW_HEADER)}")
            staged = csv.writer(staged_file)

            for fields in reader:
                if not fields:
                    continue
                counts["read"] += 1
                trip_id = fields[0].strip()
                signature = "|".join(fields[1:])

                if trip_id and trip_id in seen_ids:
                    trip, flags, reason = None, [], "duplicate_id"
                elif signature in seen_trips:
                    trip, flags, reason = None, [], "duplicate_trip"
                else:
                    trip, flags, reason = validate(fields)

                if reason:
                    counts["excluded"] += 1
                    tally(reason)
                    log.writerow([reader.line_num, trip_id, "EXCLUDED", reason]
                                 + measurements(fields))
                    continue

                seen_ids.add(trip_id)
                seen_trips.add(signature)
                detector.add(trip["pickup_hour"], float(trip["speed_kmh"]))
                staged.writerow([reader.line_num]
                                + [trip[c] for c in TRIP_COLUMNS[:-1]]
                                + [";".join(flags)])
                counts["kept"] += 1

        detector.finalise()

        # Pass 2
        hour_at = TRIP_COLUMNS.index("pickup_hour")
        speed_at = TRIP_COLUMNS.index("speed_kmh")
        with open(config.STAGED_CSV, newline="", encoding="utf-8") as staged_file, \
                open(config.CLEAN_CSV, "w", newline="", encoding="utf-8") as clean_file:
            out = csv.writer(clean_file)
            out.writerow(TRIP_COLUMNS)
            for line_number, *row in csv.reader(staged_file):
                flags = row[-1].split(";") if row[-1] else []
                if detector.is_anomaly(int(row[hour_at]), float(row[speed_at])):
                    flags.append("unusual_speed_for_hour")
                row[-1] = ";".join(flags)
                if flags:
                    counts["flagged"] += 1
                    for flag in flags:
                        tally(flag)
                    trip = dict(zip(TRIP_COLUMNS, row))
                    log.writerow([line_number, row[0], "FLAGGED", row[-1]] + [
                        trip["trip_duration"], trip["distance_km"], trip["speed_kmh"],
                        trip["passenger_count"], trip["pickup_latitude"],
                        trip["pickup_longitude"], trip["dropoff_latitude"],
                        trip["dropoff_longitude"]])
                out.writerow(row)

    config.STAGED_CSV.unlink()
    print(counts)
    print(reasons)


if __name__ == "__main__":
    main()
