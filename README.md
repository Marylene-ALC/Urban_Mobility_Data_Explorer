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
2. Install and start PostgreSQL. On Ubuntu/Debian:
   ```bash
   sudo apt update
   sudo apt install postgresql postgresql-contrib
   sudo systemctl enable --now postgresql
   ```
   On Windows, install PostgreSQL from the
   [official Windows download page](https://www.postgresql.org/download/windows/).
3. Create the database and set a password for the `postgres` user. On Ubuntu/Debian, open the PostgreSQL prompt:
   ```bash
   sudo -u postgres psql
   ```
   At the `psql` prompt, run:
   ```sql
   ALTER ROLE postgres WITH PASSWORD 'choose_a_password';
   CREATE DATABASE urban_mobility OWNER postgres;
   \q
   ```
   On Windows, open **SQL Shell (psql)** and run the same SQL commands.
4. Create your settings file and set `DATABASE_URL` to use the password you chose:
   ```bash
   cp .env.example .env        # Windows: copy .env.example .env
   ```
   For example: `postgresql://postgres:choose_a_password@localhost:5432/urban_mobility`.
5. Add the data: unzip `train.zip` so that `data/raw/train.csv` exists.
6. Create a virtual environment and install dependencies
   ```bash
   cd backend
   python3 -m venv .venv
   source .venv/bin/activate          # Windows: .venv\Scripts\activate
   pip install -r requirements.txt
   ```
   On Windows use `python` instead of `python3`.
7. Clean, load and start (all from `backend/`, with the environment active)
   ```bash
   python -m pipeline.clean_data     # writes trips_clean.csv and the log
   python -m pipeline.load_db        # rebuilds the tables and inserts the trips
   python app.py                     # API and dashboard on http://localhost:3000
   ```
   `load_db` creates the tables in the database, but drops and rebuilds those tables
   each time it runs.

Other commands: `python -m unittest` (tests) and `python -m pipeline.dump_sample`
(writes `db/dump.sql` with the schema, all zones and a 1,000-trip sample).

## Features
- Filters: date, hour, distance, duration, passengers, vendor, pickup area, hide suspicious
- Summary figures, demand and speed by hour, day x hour speed heatmap
- Clickable pickup density map, busiest routes, sortable trip table with detail view

## API
See [the API documentation](docs/api.md) for endpoint details, query parameters,
response shapes, and examples. Data endpoints accept the shared filters in
`backend/services/filters.py`; `/api/filter-options` provides database-backed
choices for the dashboard's filter suggestions.

| Route | Returns |
|---|---|
| `GET /api/meta` | date range and busiest pickup areas |
| `GET /api/filter-options` | database values for filter suggestions |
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
