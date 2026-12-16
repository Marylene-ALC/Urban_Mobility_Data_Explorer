# Urban Mobility Data Explorer

Cleans the New York City taxi trip dataset, stores it in PostgreSQL and explores it in a web dashboard.

**Video walkthrough:** ADD LINK HERE

**Stack:** Python, Flask, PostgreSQL, plain HTML/CSS/JavaScript

## Requirements
- Python 3.9 or newer
- PostgreSQL 13 or newer (running)

## Setup
1. Clone and enter the project
   ```bash
   git clone https://github.com/<owner>/Urban_Mobility_Data_Explorer.git
   cd Urban_Mobility_Data_Explorer
   ```
2. Create the database
   ```bash
   createdb -U postgres urban_mobility
   ```
3. Create your settings file, then put your PostgreSQL password in it
   ```bash
   cp .env.example .env        # Windows: copy .env.example .env
   ```
4. Add the data: unzip `train.zip` so that `data/raw/train.csv` exists.
5. Create a virtual environment and install dependencies
   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate          # Windows: .venv\Scripts\activate
   pip install -r requirements.txt
   ```
   On Windows use `python` instead of `python3`.
6. Clean, load and start (all from `backend/`, with the environment active)
   ```bash
   python -m pipeline.clean_data     # writes trips_clean.csv and the log
   python -m pipeline.load_db        # rebuilds the tables and inserts the trips
   python app.py                     # API and dashboard on http://localhost:3000
   ```

Other commands: `python -m unittest` (tests) and `python -m pipeline.dump_sample`
(writes `db/dump.sql` with the schema, all zones and a 1,000-trip sample).

## Features
- Filters: date, hour, distance, duration, passengers, vendor, pickup area, hide suspicious
- Summary figures, demand and speed by hour, day x hour speed heatmap
- Clickable pickup density map, busiest routes, sortable trip table with detail view

## API
All routes accept the filter parameters in `backend/services/filters.py`.

| Route | Returns |
|---|---|
| `GET /api/meta` | date range and busiest pickup areas |
| `GET /api/summary` | totals and averages |
| `GET /api/by-hour`, `/api/by-day-hour` | grouped metrics |
| `GET /api/zones` | pickups per grid zone |
| `GET /api/routes/top?k=10` | busiest routes |
| `GET /api/trips?sort=distance&order=desc&page=1` | one page of trips |
| `GET /api/trips/:id` | one trip |

## Structure
- `backend/pipeline/` cleaning, features, loading
- `backend/algorithms/` hand-written anomaly detector and top-K heap
- `backend/services/`, `backend/routes/` queries and endpoints
- `backend/db/` schema and connection
- `frontend/` dashboard
- `docs/` report notes and architecture diagram

## Data notes
The CSV has no fare, tip, payment or distance fields. Distance is computed from
the coordinates (straight line), so distance and speed understate road values.
