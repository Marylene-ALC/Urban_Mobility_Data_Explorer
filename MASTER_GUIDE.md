# Master guide: every file, how to run it, what happens behind the scenes

Commands are for Ubuntu or macOS. Windows differences are noted.

## 0. The whole journey

```text
train.csv
   |  python -m pipeline.clean_data
   v
trips_clean.csv  +  excluded_records.log
   |  python -m pipeline.load_db
   v
PostgreSQL: vendors, zones, trips
   |  python app.py
   v
Flask API  <-->  dashboard in your browser
```

## 1. What each file does

### Project root

| File | What it does |
|---|---|
| `README.md` | Setup instructions for the marker |
| `.env.example` | Template for your settings |
| `.env` | Your real password (you create it, never commit it) |
| `.gitignore` | Tells Git what not to upload |

### backend/

| File | What it does | Used by |
|---|---|---|
| `requirements.txt` | Lists the Python packages | `pip install` |
| `config.py` | File locations and cleaning limits | almost everything |
| `app.py` | Starts the server and defines the web addresses | you run it |
| `pipeline/validate.py` | Judges one row: keep, flag or reject | `clean_data.py` |
| `pipeline/features.py` | Distance, speed, time of day, weekend | `validate.py`, `zones.py` |
| `pipeline/clean_data.py` | Runs the cleaning over the whole file | you run it |
| `pipeline/zones.py` | Turns coordinates into named squares | `load_db.py` |
| `pipeline/load_db.py` | Builds the tables and inserts the trips | you run it |
| `pipeline/dump_sample.py` | Creates `db/dump.sql` for submission | you run it |
| `algorithms/outlier_detector.py` | Finds speeds that are odd for that hour | `clean_data.py` |
| `algorithms/top_k.py` | Picks the busiest routes | `trip_queries.py` |
| `db/schema.sql` | Describes the tables and indexes | `load_db.py`, `dump_sample.py` |
| `db/connection.py` | Opens the database connection | loaders and queries |
| `services/filters.py` | Turns your filters into safe SQL conditions | `trip_queries.py` |
| `services/trip_queries.py` | All the questions asked of the database | `app.py` |
| `tests/test_pipeline.py` | Checks the logic still works | you run it |
| `logs/excluded_records.log` | Rejected and flagged rows (created by cleaning) | your report |

The empty `__init__.py` files tell Python that a folder holds importable code.

### frontend/

| File | What it does |
|---|---|
| `index.html` | Filters, chart boxes and tables |
| `css/styles.css` | Looks and phone layout |
| `js/api.js` | Sends requests to the backend |
| `js/charts.js` | Draws bars, heatmap and map |
| `js/main.js` | Reacts to clicks and fills the page |

### data/ and docs/

| File | What it does |
|---|---|
| `data/raw/train.csv` | The original data (you add it) |
| `data/processed/trips_clean.csv` | The cleaned data (created by cleaning) |
| `docs/report_notes.md` | Starting material for your PDF report |
| `docs/architecture.mmd`, `.png` | The system diagram, as text and picture |

## 2. Run it step by step

### Step A: Set up (once)

From the project root:

```bash
createdb -U postgres -h localhost urban_mobility
cp .env.example .env            # then edit the password
cd backend
python3 -m venv .venv
source .venv/bin/activate       # Windows: .venv\Scripts\activate
pip install -r requirements.txt
```

Put `train.csv` in `data/raw/`. For a quick first try, use 20,000 rows:

```bash
head -n 20001 ~/Downloads/train.csv > ../data/raw/train.csv
```

All commands below run from `backend/` with the environment active. On Windows use `python`.

### Step B: Run the tests

```bash
python -m unittest -v
```

**Behind the scenes:** small made-up examples go through the logic. No database is needed. Each line should end in `ok`.

### Step C: Judge one row yourself

```bash
python -c "
from pipeline.validate import validate
row = 'id2875421,2,2016-03-14 17:24:55,2016-03-14 17:32:30,1,-73.9821,40.7679,-73.9646,40.7656,N,455'
print(validate(row.split(',')))
"
```

You get three things: the trip with its new clues, a list of flags and a rejection reason (`None` means kept).

**Experiment:** change the passenger count `1` to `0` and run it again.

### Step D: Clean the data

```bash
python -m pipeline.clean_data
```

**Behind the scenes:**
1. Reads one row at a time.
2. Checks for duplicates, then calls `validate()`.
3. Adds each kept speed to the detector's bucket for that hour.
4. Writes kept rows to a temporary file.
5. Reads that file again, labels odd speeds and writes the final file.

**Look at the results:**

```bash
head -n 5 ../data/processed/trips_clean.csv
head -n 10 logs/excluded_records.log
grep -c EXCLUDED logs/excluded_records.log
grep -c FLAGGED logs/excluded_records.log
```

### Step E: Load the database

```bash
python -m pipeline.load_db
```

**Behind the scenes:** it rebuilds the tables, works out each trip's zones and inserts 5,000 rows at a time. If anything fails, the whole load is undone.

**Look inside:**

```bash
psql -U postgres -h localhost -d urban_mobility
```

```sql
\dt
\d trips
SELECT count(*) FROM trips;
SELECT * FROM trips LIMIT 3;
SELECT pickup_hour, count(*) FROM trips GROUP BY pickup_hour ORDER BY pickup_hour;
\q
```

### Step F: Start the server

```bash
python app.py
```

Leave it running. Open a second terminal:

```bash
curl "http://localhost:3000/api/summary"
curl "http://localhost:3000/api/summary?hourFrom=8&hourTo=9"
curl "http://localhost:3000/api/trips?sort=distance&order=desc"
curl "http://localhost:3000/api/summary?vendor=abc"
```

The last one should be refused with a clear message. Every request also appears in the server's terminal. Press `Ctrl+C` there to stop.

### Step G: Watch the dashboard work

1. Open http://localhost:3000.
2. Press `F12` and open the **Network** tab.
3. Set "Hour from" to 8 and click **Apply**.

You will see the page ask for `summary`, `by-hour`, `by-day-hour`, `zones`, `top` and `trips`. Click one to see its address and the answer.

### Step H: Create the database dump

```bash
python -m pipeline.dump_sample
```

This writes `db/dump.sql` with the tables, zones and 1,000 sample trips. Commit it.

## 3. What happens when you click Apply

```text
main.js      collects the filter values
   |
api.js       sends  /api/summary?hourFrom=8
   |
app.py       picks the matching function
   |
trip_queries.py  asks filters.py for the WHERE clause
   |
PostgreSQL   counts and averages
   |
main.js      receives the answer and draws it (charts.js)
```

## 4. When something breaks

| Message | What to do |
|---|---|
| `DATABASE_URL is missing` | Create `.env` in the project root |
| `password authentication failed` | Fix the password in `.env` |
| `database "urban_mobility" does not exist` | Run the `createdb` command |
| `Dataset not found` | Put `train.csv` in `data/raw/` |
| `No module named ...` | Activate the environment and run from `backend/` |
| `Address already in use` | Change `PORT` in `.env` |
| Page is empty | Check the server terminal and run `load_db` again |
