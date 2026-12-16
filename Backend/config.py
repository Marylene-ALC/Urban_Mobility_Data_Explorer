"""Central settings: paths, secrets and cleaning thresholds live only here."""
import os
from pathlib import Path

from dotenv import load_dotenv

BACKEND = Path(__file__).resolve().parent
ROOT = BACKEND.parent
load_dotenv(ROOT / ".env")

PORT = int(os.getenv("PORT", "3000"))
DATABASE_URL = os.getenv("DATABASE_URL")

RAW_CSV = ROOT / "data" / "raw" / "train.csv"
STAGED_CSV = ROOT / "data" / "processed" / "staged.csv"
CLEAN_CSV = ROOT / "data" / "processed" / "trips_clean.csv"
LOG_FILE = BACKEND / "logs" / "excluded_records.log"
SCHEMA_SQL = BACKEND / "db" / "schema.sql"
DUMP_SQL = BACKEND / "db" / "dump.sql"
FRONTEND = ROOT / "frontend"

# Rows breaking these limits are removed (and logged)
NYC = {"min_lat": 40.49, "max_lat": 40.93, "min_lng": -74.27, "max_lng": -73.68}
MIN_DURATION_S = 60
MAX_DURATION_S = 3 * 60 * 60
MIN_DISTANCE_KM = 0.1
MAX_SPEED_KMH = 120
MIN_PASSENGERS = 1
MAX_PASSENGERS = 6

# Rows breaking these are kept but marked as suspicious
FAST_KMH = 80
SLOW_KMH = 2
LONG_KM = 40
DURATION_MISMATCH_S = 2
ROBUST_Z = 3.5

ZONE_SIZE_DEG = 0.01  # grid cell of roughly 1.1 km x 0.85 km
