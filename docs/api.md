# API documentation

The Urban Mobility Data Explorer API is served by Flask in `backend/app.py`.
Every API route uses `GET` and returns JSON. The dashboard and API share an
origin, so browser requests use paths such as `/api/summary`.

The examples below show the shape of responses. Names, IDs, dates, and numbers
are illustrative; actual values depend on the trips loaded into PostgreSQL.

## Start the server

Configure `DATABASE_URL` in the project-root `.env` file, make sure PostgreSQL
is running and the database has been loaded, then start the app from `backend/`:

```bash
cd backend
python app.py
```

By default the base URL is `http://localhost:3000`. To select another port, set
the `PORT` environment variable. The server must remain running while you make
requests.

## Try it with Postman

1. Start the server and create a new request in Postman.
2. Select **GET** and enter a full URL, for example:
   `http://localhost:3000/api/summary`.
3. Use the **Params** tab to add filters. For example, add `zone` = `1` and
   `excludeSuspicious` = `true`.
4. Click **Send**. The JSON response appears in the response body.

No authorization is configured for this local API, so leave Postman's
**Authorization** tab set to **No Auth**. This is appropriate for local
development; a network-accessible deployment should add access controls.

Equivalent command-line request:

```bash
curl "http://localhost:3000/api/summary?zone=1&excludeSuspicious=true"
```

## Endpoint overview

| Method and path | Purpose |
|---|---|
| `GET /api/meta` | Date range and commonly used pickup zones |
| `GET /api/filter-options` | Database-backed values and suggestions for filter controls |
| `GET /api/summary` | Overall trip count, averages, and suspicious count |
| `GET /api/by-hour` | Metrics grouped by pickup hour |
| `GET /api/by-day-hour` | Metrics grouped by weekday and pickup hour |
| `GET /api/zones` | Pickup counts and map coordinates for zones |
| `GET /api/routes/top` | Busiest pickup-to-drop-off zone pairs |
| `GET /api/trips` | A sortable, paginated list of trips |
| `GET /api/trips/<trip_id>` | Full details for one trip |

The shared filters described below apply to summary, grouping, zones, routes,
and trip-list endpoints. They do not apply to `/api/meta` or an individual
`/api/trips/<trip_id>` lookup.

## Endpoints and examples

### 1. Dataset metadata — `GET /api/meta`

Returns the earliest and latest pickup dates in the loaded data, plus up to 40
pickup zones ranked by number of trips. The dashboard uses this to populate
the date controls and zone selector.

Request:

```http
GET http://localhost:3000/api/meta
```

Example response:

```json
{
  "first_date": "2016-01-01",
  "last_date": "2016-01-31",
  "zones": [
    {"zone_id": 101, "label": "Zone 101"},
    {"zone_id": 205, "label": "Zone 205"}
  ]
}
```

### 2. Database-backed filter choices — `GET /api/filter-options`

Returns values currently present in PostgreSQL so the dashboard can suggest
valid filter inputs. The pickup-area and category values are actual distinct
values from trips. The date list contains dates with pickups. Distance and
duration suggestions are representative observed values at the 10th, 25th,
50th, 75th, and 90th percentiles (duplicates are removed); duration values
are converted from seconds to minutes.

Request:

```http
GET http://localhost:3000/api/filter-options
```

Example response:

```json
{
  "dates": ["2016-01-01", "2016-01-02"],
  "hours": [0, 1, 7, 8, 9, 17, 18],
  "distances_km": [0.2, 1.1, 2.4, 4.8, 12.6],
  "durations_minutes": [2.0, 5.5, 8.0, 13.0, 25.0],
  "passengers": [1, 2, 3, 4],
  "vendors": [
    {"vendor_id": 1, "name": "Vendor name"}
  ],
  "zones": [
    {"zone_id": 101, "label": "Zone 101"}
  ]
}
```

The dashboard loads suggestions from this endpoint when it starts. Focusing a
filter opens its suggestion list; typing narrows the list, and a suggestion can
be selected with a click or the keyboard. Dates, hours, vendors, passenger
counts, and every pickup zone come from the database. Distance and duration
suggestions use representative observed percentile values rather than every
recorded measurement. The text fields also accept typed values; numeric values
are validated by the API when submitted. This endpoint requires the trip
tables to be loaded in the database. On dashboard load, the date controls use
the earliest and latest available pickup dates as their default range and
calendar bounds, so the calendar opens within the dataset's date period
without excluding any of its trips.

### 3. Summary metrics — `GET /api/summary`

Returns metrics for all trips matching the optional filters:

- `trips`: number of matching trips
- `avg_minutes`: average duration in minutes
- `avg_km`: average straight-line distance in kilometres
- `avg_speed`: average calculated speed in km/h
- `suspicious`: matching trips that have a suspicious-reason flag

Request with filters:

```http
GET http://localhost:3000/api/summary?startDate=2016-01-01&endDate=2016-01-07&zone=101&excludeSuspicious=true
```

Example response:

```json
{
  "trips": 824,
  "avg_minutes": 11.42,
  "avg_km": 3.18,
  "avg_speed": 16.71,
  "suspicious": 0
}
```

If filters match no trips, `trips` and `suspicious` are zero and the averages
are `null`.

### 4. Metrics by pickup hour — `GET /api/by-hour`

Returns one array item per pickup hour that has matching trips. Each item
contains the metrics from `/api/summary` plus `pickup_hour` (0–23).

Request:

```http
GET http://localhost:3000/api/by-hour?startDate=2016-01-01&endDate=2016-01-07
```

Example response:

```json
[
  {
    "pickup_hour": 8,
    "trips": 342,
    "avg_minutes": 10.83,
    "avg_km": 2.91,
    "avg_speed": 16.12
  },
  {
    "pickup_hour": 9,
    "trips": 297,
    "avg_minutes": 11.05,
    "avg_km": 3.02,
    "avg_speed": 16.4
  }
]
```

Hours without trips are not included in the response; the frontend displays
those hours as zero.

### 5. Metrics by weekday and hour — `GET /api/by-day-hour`

Returns metrics grouped by both `day_of_week` and `pickup_hour`. Weekdays are
numbered `0` for Sunday through `6` for Saturday.

Request:

```http
GET http://localhost:3000/api/by-day-hour?hourFrom=7&hourTo=9
```

Example response:

```json
[
  {
    "day_of_week": 1,
    "pickup_hour": 8,
    "trips": 90,
    "avg_minutes": 10.7,
    "avg_km": 2.85,
    "avg_speed": 16.0
  },
  {
    "day_of_week": 2,
    "pickup_hour": 8,
    "trips": 104,
    "avg_minutes": 11.2,
    "avg_km": 3.1,
    "avg_speed": 16.6
  }
]
```

### 6. Pickup-zone activity — `GET /api/zones`

Returns a pickup count and map position for each zone with matching pickups.
The coordinates are the grid zone's center.

Request:

```http
GET http://localhost:3000/api/zones?startDate=2016-01-01&endDate=2016-01-07
```

Example response:

```json
[
  {
    "zone_id": 101,
    "label": "Zone 101",
    "lat": 40.75,
    "lng": -73.98,
    "trips": 1250
  },
  {
    "zone_id": 205,
    "label": "Zone 205",
    "lat": 40.76,
    "lng": -73.97,
    "trips": 840
  }
]
```

### 7. Busiest routes — `GET /api/routes/top`

Groups trips by pickup and drop-off zone, then returns the busiest routes.
`k` is optional, defaults to `10`, and is clamped to the range 1–50. Shared
filters apply to the trips counted for each route.

Request:

```http
GET http://localhost:3000/api/routes/top?k=5&vendor=1
```

Example response:

```json
[
  {
    "from_id": 101,
    "to_id": 205,
    "from": "Zone 101",
    "to": "Zone 205",
    "trips": 640,
    "avg_minutes": 14.2,
    "avg_km": 4.8,
    "avg_speed": 20.3
  },
  {
    "from_id": 205,
    "to_id": 101,
    "from": "Zone 205",
    "to": "Zone 101",
    "trips": 530,
    "avg_minutes": 13.8,
    "avg_km": 4.6,
    "avg_speed": 20.0
  }
]
```

Results are ranked by trip count, busiest first. An invalid `k` value falls
back to the default of 10.

### 8. Paginated trip list — `GET /api/trips`

Returns at most 20 trips per page. Every trip contains:

- `trip_id`, `vendor_id`, and `pickup_datetime`
- `passenger_count`
- `trip_duration` in seconds
- `distance_km` and `speed_kmh`
- `suspicious_reason` (string or `null`)

Optional list parameters:

| Parameter | Default | Accepted values and behavior |
|---|---|---|
| `page` | `1` | Integer; clamped to 1–10,000 |
| `sort` | `time` | `time`, `distance`, `duration`, or `speed` |
| `order` | `desc` | `asc` for ascending; any other value uses descending |

Request:

```http
GET http://localhost:3000/api/trips?zone=101&page=1&sort=distance&order=desc
```

Example response:

```json
{
  "page": 1,
  "hasMore": true,
  "trips": [
    {
      "trip_id": "sample-trip-001",
      "vendor_id": 1,
      "pickup_datetime": "2016-01-03 08:30:00",
      "passenger_count": 2,
      "trip_duration": 900,
      "distance_km": 5.4,
      "speed_kmh": 21.6,
      "suspicious_reason": null
    }
  ]
}
```

`hasMore` is `true` when another page is available. If `sort` is not one of
the accepted values, the API returns `400 Bad Request`.

### 9. One trip's details — `GET /api/trips/<trip_id>`

Replace `<trip_id>` with the trip's ID from `/api/trips`. This response
includes the trip-list fields plus drop-off time, time-of-day category,
store-and-forward status, and pickup/drop-off zone labels.

Request:

```http
GET http://localhost:3000/api/trips/sample-trip-001
```

Example response:

```json
{
  "trip_id": "sample-trip-001",
  "vendor_id": 1,
  "pickup_datetime": "2016-01-03 08:30:00",
  "passenger_count": 2,
  "trip_duration": 900,
  "distance_km": 5.4,
  "speed_kmh": 21.6,
  "suspicious_reason": null,
  "dropoff_datetime": "2016-01-03 08:45:00",
  "time_of_day": "morning_rush",
  "store_and_fwd": false,
  "pickup_zone": "Zone 101",
  "dropoff_zone": "Zone 205"
}
```

## Shared filters

These optional parameters can be added to `/api/summary`, `/api/by-hour`,
`/api/by-day-hour`, `/api/zones`, `/api/routes/top`, or `/api/trips`.
Parameters can be combined; all conditions must match.

| Parameter | Example | Meaning |
|---|---|---|
| `startDate` | `2016-01-01` | Include pickups on or after this date |
| `endDate` | `2016-01-07` | Include pickups through this date (inclusive) |
| `hourFrom` | `8` | Minimum pickup hour |
| `hourTo` | `18` | Maximum pickup hour |
| `minDistance` | `1.5` | Minimum distance in kilometres |
| `maxDistance` | `20` | Maximum distance in kilometres |
| `minDuration` | `5` | Minimum duration in minutes |
| `maxDuration` | `60` | Maximum duration in minutes |
| `passengers` | `2` | Exact passenger count |
| `vendor` | `1` | Exact vendor ID |
| `zone` | `101` | Exact pickup zone ID |
| `excludeSuspicious` | `true` | Omit trips with a suspicious-reason flag |

Dates must be real dates in `YYYY-MM-DD` format. The end date is inclusive:
the server internally uses the following day as an exclusive upper limit.
Numeric filter values must be finite and between 0 and 1,000,000.
`excludeSuspicious` only filters when its value is exactly `true`.

Combined example:

```http
GET http://localhost:3000/api/trips?startDate=2016-01-01&endDate=2016-01-07&hourFrom=8&minDistance=1.5&passengers=2&excludeSuspicious=true&page=1&sort=distance&order=desc
```

## Errors and status codes

For example, an invalid numeric filter returns HTTP `400`:

```http
GET http://localhost:3000/api/summary?zone=abc
```

```json
{"error": "zone must be a positive number"}
```

| Status | Meaning |
|---|---|
| `200 OK` | Request succeeded |
| `400 Bad Request` | Invalid date or numeric filter, or unsupported trip sort field |
| `404 Not Found` | Requested trip ID does not exist |
| `500 Internal Server Error` | Unexpected server or database error |

Example for a trip ID that does not exist:

```json
{"error": "Trip not found"}
```

Unexpected exception details are logged by Flask and are not exposed in the
`500` response.
