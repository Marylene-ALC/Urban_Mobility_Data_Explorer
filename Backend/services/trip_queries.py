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
