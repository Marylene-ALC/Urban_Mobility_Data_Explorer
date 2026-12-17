"""Loads data/processed/trips_clean.csv into PostgreSQL in batches.

Run from backend/:  python -m pipeline.load_db
"""
import csv
import json
import sys

import config
from db.connection import connect
from pipeline.clean_data import TRIP_COLUMNS
from pipeline.zones import zone_centre, zone_label

BATCH_SIZE = 5000
DB_COLUMNS = TRIP_COLUMNS + ["pickup_zone_id", "dropoff_zone_id"]
ZONE_COLUMNS = ["zone_id", "center_lat", "center_lng", "label"]


def insert_rows(cursor, table, columns, rows):
    """Sends many rows as one JSON parameter; PostgreSQL expands it."""
    if not rows:
        return
    names = ", ".join(columns)
    cursor.execute(
        f"INSERT INTO {table} ({names}) "
        f"SELECT {names} FROM json_populate_recordset(NULL::{table}, %s::json)",
        (json.dumps(rows),),
    )


def main():
    if not config.CLEAN_CSV.exists():
        sys.exit("Run the cleaning step first: python -m pipeline.clean_data")

    zones, new_zones, batch = {}, [], []
    total = 0

    def zone_id(lat, lng):
        key = zone_centre(float(lat), float(lng))
        if key not in zones:
            zones[key] = len(zones) + 1
            new_zones.append(dict(zip(ZONE_COLUMNS, (zones[key], *key, zone_label(*key)))))
        return zones[key]

    conn = connect()
    try:
        with conn, conn.cursor() as cursor:  # one transaction: all or nothing
            cursor.execute(config.SCHEMA_SQL.read_text(encoding="utf-8"))
            cursor.execute("INSERT INTO vendors VALUES (1, 'Vendor 1'), (2, 'Vendor 2')")

            def flush():
                nonlocal total
                insert_rows(cursor, "zones", ZONE_COLUMNS, new_zones)  # before trips
                insert_rows(cursor, "trips", DB_COLUMNS, batch)
                total += len(batch)
                new_zones.clear()
                batch.clear()
                print(f"\rInserted {total:,} trips", end="", flush=True)

            with open(config.CLEAN_CSV, newline="", encoding="utf-8") as clean_file:
                for row in csv.DictReader(clean_file):
                    row["suspicious_reason"] = row["suspicious_reason"] or None
                    row["pickup_zone_id"] = zone_id(row["pickup_latitude"], row["pickup_longitude"])
                    row["dropoff_zone_id"] = zone_id(row["dropoff_latitude"], row["dropoff_longitude"])
                    batch.append(row)
                    if len(batch) == BATCH_SIZE:
                        flush()
            flush()

        with conn, conn.cursor() as cursor:
            cursor.execute("ANALYZE")
        print(f"\nDone. {len(zones)} zones.")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
