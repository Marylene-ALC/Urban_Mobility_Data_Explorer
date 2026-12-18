"""All SQL used by the API.

Numbers are cast to int / float8 and timestamps to text, so the JSON holds
real numbers and unchanged New York times.
"""
from algorithms.top_k import top_k
from db.connection import connect
from services.filters import BadRequest, build_where


def run(sql, params=()):
    """Runs one query and returns a list of dictionaries."""
    conn = connect()
    try:
        with conn.cursor() as cursor:
            cursor.execute(sql, params or None)
            names = [column[0] for column in cursor.description]
            return [dict(zip(names, record)) for record in cursor.fetchall()]
    finally:
        conn.close()


METRICS = """count(*)::int AS trips,
  round(avg(t.trip_duration) / 60, 2)::float8 AS avg_minutes,
  round(avg(t.distance_km)::numeric, 2)::float8 AS avg_km,
  round(avg(t.speed_kmh)::numeric, 2)::float8 AS avg_speed"""


def grouped(columns, query):
    """Aggregates the filtered trips by fixed column names."""
    where, params = build_where(query)
    return run(f"SELECT {columns}, {METRICS} FROM trips t {where} "
               f"GROUP BY {columns} ORDER BY {columns}", params)


def by_hour(query):
    return grouped("t.pickup_hour", query)


def by_day_hour(query):
    return grouped("t.day_of_week, t.pickup_hour", query)


def summary(query):
    where, params = build_where(query)
    return run(f"SELECT {METRICS}, count(t.suspicious_reason)::int AS suspicious "
               f"FROM trips t {where}", params)[0]


def zone_activity(query):
    """Pickups per zone, drawn as the dashboard's map."""
    where, params = build_where(query)
    return run(f"""SELECT z.zone_id, z.label, z.center_lat AS lat, z.center_lng AS lng,
                          count(*)::int AS trips
                   FROM trips t JOIN zones z ON z.zone_id = t.pickup_zone_id {where}
                   GROUP BY z.zone_id""", params)


def top_routes(query):
    """SQL counts each route; our own min-heap picks the k busiest."""
    try:
        k = int(query.get("k", 10))
    except ValueError:
        k = 10
    k = min(max(k, 1), 50)
    where, params = build_where(query)
    routes = run(f"SELECT t.pickup_zone_id AS from_id, t.dropoff_zone_id AS to_id, {METRICS} "
                 f"FROM trips t {where} GROUP BY t.pickup_zone_id, t.dropoff_zone_id", params)
    best = top_k(routes, k, lambda route: route["trips"])
    labels = {z["zone_id"]: z["label"] for z in run("SELECT zone_id, label FROM zones")}
    return [{**r, "from": labels[r["from_id"]], "to": labels[r["to_id"]]} for r in best]


SORTABLE = {
    "time": "t.pickup_datetime",
    "distance": "t.distance_km",
    "duration": "t.trip_duration",
    "speed": "t.speed_kmh",
}

TRIP_FIELDS = """t.trip_id, t.vendor_id, t.pickup_datetime::text AS pickup_datetime,
  t.passenger_count, t.trip_duration, t.distance_km::float8 AS distance_km,
  t.speed_kmh::float8 AS speed_kmh, t.suspicious_reason"""

PAGE_SIZE = 20


def list_trips(query):
    """One page of trips. Asks for one extra row to detect a next page."""
    sort = SORTABLE.get(query.get("sort", "time"))
    if not sort:
        raise BadRequest(f"sort must be one of: {', '.join(SORTABLE)}")
    order = "ASC" if query.get("order") == "asc" else "DESC"
    try:
        page = int(query.get("page", 1))
    except ValueError:
        page = 1
    page = min(max(page, 1), 10000)
    where, params = build_where(query)
    rows = run(f"SELECT {TRIP_FIELDS} FROM trips t {where} "
               f"ORDER BY {sort} {order}, t.trip_id "
               f"LIMIT {PAGE_SIZE + 1} OFFSET {(page - 1) * PAGE_SIZE}", params)
    return {"page": page, "hasMore": len(rows) > PAGE_SIZE, "trips": rows[:PAGE_SIZE]}


def trip_by_id(trip_id):
    rows = run(f"""SELECT {TRIP_FIELDS}, t.dropoff_datetime::text AS dropoff_datetime,
          t.time_of_day, t.store_and_fwd, p.label AS pickup_zone, d.label AS dropoff_zone
        FROM trips t
        JOIN zones p ON p.zone_id = t.pickup_zone_id
        JOIN zones d ON d.zone_id = t.dropoff_zone_id
        WHERE t.trip_id = %s""", [trip_id])
    return rows[0] if rows else None


def meta():
    result = run("SELECT min(pickup_datetime)::date::text AS first_date, "
                 "max(pickup_datetime)::date::text AS last_date FROM trips")[0]
    result["zones"] = run("""SELECT z.zone_id, z.label FROM zones z
        JOIN trips t ON t.pickup_zone_id = z.zone_id
        GROUP BY z.zone_id ORDER BY count(*) DESC LIMIT 40""")
    return result


def filter_options():
    """Return real database values for filter dropdowns and autocomplete."""
    return run("""
        WITH distance_choices AS (
            SELECT percentile_disc(ARRAY[0.1, 0.25, 0.5, 0.75, 0.9]::double precision[])
                   WITHIN GROUP (ORDER BY distance_km) AS value_array
            FROM trips
        ),
        duration_choices AS (
            SELECT percentile_disc(ARRAY[0.1, 0.25, 0.5, 0.75, 0.9]::double precision[])
                   WITHIN GROUP (ORDER BY trip_duration) AS value_array
            FROM trips
        )
        SELECT
            COALESCE((
                SELECT json_agg(d.pickup_date ORDER BY d.pickup_date)
                FROM (SELECT DISTINCT pickup_datetime::date::text AS pickup_date FROM trips) d
            ), '[]'::json) AS dates,
            COALESCE((
                SELECT json_agg(h.pickup_hour ORDER BY h.pickup_hour)
                FROM (SELECT DISTINCT pickup_hour FROM trips) h
            ), '[]'::json) AS hours,
            COALESCE((
                SELECT json_agg(v.value ORDER BY v.value)
                FROM (
                    SELECT DISTINCT sample::float8 AS value
                    FROM distance_choices
                    CROSS JOIN LATERAL unnest(value_array) AS samples(sample)
                ) v
            ), '[]'::json) AS distances_km,
            COALESCE((
                SELECT json_agg(v.value ORDER BY v.value)
                FROM (
                    SELECT DISTINCT sample::float8 / 60.0 AS value
                    FROM duration_choices
                    CROSS JOIN LATERAL unnest(value_array) AS samples(sample)
                ) v
            ), '[]'::json) AS durations_minutes,
            COALESCE((
                SELECT json_agg(p.passenger_count ORDER BY p.passenger_count)
                FROM (SELECT DISTINCT passenger_count FROM trips) p
            ), '[]'::json) AS passengers,
            COALESCE((
                SELECT json_agg(json_build_object('vendor_id', v.vendor_id, 'name', v.name)
                                ORDER BY v.vendor_id)
                FROM vendors v
                WHERE EXISTS (SELECT 1 FROM trips t WHERE t.vendor_id = v.vendor_id)
            ), '[]'::json) AS vendors,
            COALESCE((
                SELECT json_agg(json_build_object('zone_id', z.zone_id, 'label', z.label)
                                ORDER BY z.label)
                FROM zones z
                WHERE EXISTS (SELECT 1 FROM trips t WHERE t.pickup_zone_id = z.zone_id)
            ), '[]'::json) AS zones
    """)[0]
