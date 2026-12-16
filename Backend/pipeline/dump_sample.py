"""Writes db/dump.sql: schema, vendors, zones and a 1,000-trip sample.

A dump of the full table is too large for GitHub (100 MB file limit).
Run from backend/:  python -m pipeline.dump_sample
"""
import config
from db.connection import connect


def inserts(cursor, table, query):
    cursor.execute(f"SELECT row_to_json(t)::text AS row FROM ({query}) t")
    # Doubling single quotes keeps the JSON safe inside an SQL string
    rows = ",\n".join(record[0] for record in cursor.fetchall()).replace("'", "''")
    return (f"INSERT INTO {table} SELECT * FROM "
            f"json_populate_recordset(NULL::{table}, '[\n{rows}\n]');\n")


def main():
    conn = connect()
    try:
        with conn.cursor() as cursor:
            parts = [
                config.SCHEMA_SQL.read_text(encoding="utf-8"),
                inserts(cursor, "vendors", "SELECT * FROM vendors"),
                inserts(cursor, "zones", "SELECT * FROM zones"),
                inserts(cursor, "trips", "SELECT * FROM trips ORDER BY md5(trip_id) LIMIT 1000"),
            ]
        config.DUMP_SQL.write_text("\n".join(parts), encoding="utf-8")
        print(f"Wrote {config.DUMP_SQL}")
    finally:
        conn.close()


if __name__ == "__main__":
    main()
