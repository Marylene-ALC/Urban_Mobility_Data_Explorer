-- PostgreSQL schema. Running it rebuilds the tables from scratch.
DROP TABLE IF EXISTS trips, zones, vendors;

CREATE TABLE vendors (
    vendor_id  SMALLINT PRIMARY KEY,
    name       TEXT NOT NULL
);

-- A zone is one cell of a 0.01 degree grid. Each location is stored once.
CREATE TABLE zones (
    zone_id     INTEGER PRIMARY KEY,
    center_lat  DOUBLE PRECISION NOT NULL,
    center_lng  DOUBLE PRECISION NOT NULL,
    label       TEXT NOT NULL,
    UNIQUE (center_lat, center_lng)
);

CREATE TABLE trips (
    trip_id            TEXT PRIMARY KEY,
    vendor_id          SMALLINT NOT NULL REFERENCES vendors,
    pickup_datetime    TIMESTAMP NOT NULL,          -- New York local time
    dropoff_datetime   TIMESTAMP NOT NULL,
    passenger_count    SMALLINT NOT NULL CHECK (passenger_count BETWEEN 1 AND 6),
    pickup_longitude   DOUBLE PRECISION NOT NULL,
    pickup_latitude    DOUBLE PRECISION NOT NULL,
    dropoff_longitude  DOUBLE PRECISION NOT NULL,
    dropoff_latitude   DOUBLE PRECISION NOT NULL,
    pickup_zone_id     INTEGER NOT NULL REFERENCES zones,
    dropoff_zone_id    INTEGER NOT NULL REFERENCES zones,
    store_and_fwd      BOOLEAN NOT NULL,
    trip_duration      INTEGER NOT NULL CHECK (trip_duration > 0),  -- seconds
    -- Derived features, stored so filters can use indexes
    distance_km        REAL NOT NULL,
    speed_kmh          REAL NOT NULL,
    pickup_hour        SMALLINT NOT NULL,
    day_of_week        SMALLINT NOT NULL,           -- 0 = Sunday
    time_of_day        TEXT NOT NULL,
    is_weekend         BOOLEAN NOT NULL,
    suspicious_reason  TEXT,                        -- NULL = nothing unusual
    CHECK (dropoff_datetime > pickup_datetime)
);

CREATE INDEX idx_trips_pickup_time ON trips (pickup_datetime);
CREATE INDEX idx_trips_hour        ON trips (pickup_hour);
CREATE INDEX idx_trips_distance    ON trips (distance_km);
CREATE INDEX idx_trips_duration    ON trips (trip_duration);
CREATE INDEX idx_trips_zones       ON trips (pickup_zone_id, dropoff_zone_id);


