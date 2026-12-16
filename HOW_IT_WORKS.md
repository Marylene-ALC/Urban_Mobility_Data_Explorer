# How our project works (the simple version)

Imagine a **giant shoebox full of taxi receipts** from New York. Some are torn, some are copies and some say silly things. We tidy them up, put them in a filing cabinet and build a screen where anyone can ask questions about them.

## The big picture

```text
 1. MESSY BOX        train.csv: every taxi trip, good and bad
        |
        v
 2. CLEAN            throw out broken trips and write down why
        |
        v
 3. ADD CLUES        work out distance, speed and time of day
        |
        v
 4. SPOT ODD ONES    stick a label on strange trips, but keep them
        |
        v
 5. FILE AWAY        put the trips in the database
        |
        v
 6. ANSWER           the backend fetches what you ask for
        |
        v
 7. SHOW             the web page draws charts and tables
```

Steps 2 to 4 happen with one command, step 5 with another, and steps 6 and 7 with a third.

## Step 1: The messy box

**File:** `data/raw/train.csv`

It is one very long list. Each line is one taxi ride: when it started, when it ended, where from, where to, how many people and how many seconds it took.

## Step 2: Clean

**Files:** `backend/pipeline/clean_data.py` and `validate.py`

A checker looks at one ride at a time and asks:

| Question | If the answer is bad |
|---|---|
| Is anything blank? | Throw it out |
| Have I seen this ride before? | Throw it out |
| Do the dates make sense? Did it end after it started? | Throw it out |
| Were there 1 to 6 passengers? | Throw it out |
| Did it start and end in New York? | Throw it out |
| Did it last between 1 minute and 3 hours? | Throw it out |
| Did the taxi move at least 100 metres? | Throw it out |
| Was it slower than 120 km/h? | Throw it out |

A few smaller checks (such as the taxi company number) work the same way.

Nothing disappears secretly. Every rejected ride is written in `backend/logs/excluded_records.log` with the reason.

## Step 3: Add clues

**File:** `backend/pipeline/features.py`

The list doesn't tell us everything, so we work some things out.

| Clue | How |
|---|---|
| Distance | Measure a straight line from start to end, like a bird flying |
| Speed | Distance divided by time |
| Time of day | Morning rush, midday, evening rush or night |
| Weekend | Was it Saturday or Sunday? |

A real taxi follows roads, so the true distance is longer than ours.

## Step 4: Spot the odd ones

**File:** `backend/algorithms/outlier_detector.py`

Driving fast at 4 in the morning is normal. Driving that fast at 5 in the afternoon is strange.

So for each hour of the day we:
1. Sort speeds into many little buckets, like sorting marbles by size.
2. Find the middle speed.
3. See how far from the middle most rides are.
4. Label any ride that is much further away than that.

These rides are **kept** and marked as suspicious.

The result of steps 2 to 4 is a tidy list: `data/processed/trips_clean.csv`.

## Step 5: File away

**Files:** `backend/pipeline/load_db.py` and `backend/db/schema.sql`

The database is a filing cabinet with three drawers:

| Drawer | What is inside |
|---|---|
| `vendors` | The two taxi companies |
| `zones` | Small squares of the city, each written down once |
| `trips` | Every clean ride, pointing to its company and squares |

We also make **indexes**. They are like the index at the back of a book: they help find things without reading every page.

## Step 6: Answer

**Files:** `backend/app.py`, `services/filters.py`, `services/trip_queries.py`

The backend is like a waiter:
1. The web page places an order: "rides between 8 and 9 in the morning".
2. `filters.py` checks that the order makes sense.
3. `trip_queries.py` asks the database.
4. The waiter brings the answer back.

For the 10 most popular journeys we use our own tool, `algorithms/top_k.py`. It keeps a podium with only 10 places. A new journey gets on only if it beats the weakest one there.

## Step 7: Show

**Files:** everything in `frontend/`

| File | Its job |
|---|---|
| `index.html` | The boxes and buttons on the page |
| `css/styles.css` | Colours and layout |
| `js/api.js` | Carries questions to the backend |
| `js/charts.js` | Draws the charts and map |
| `js/main.js` | Decides what happens when you click |

## Follow one ride

A ride starts at 17:24 on 14 March 2016 and lasts 455 seconds.

1. **Clean:** nothing is blank and it is inside New York, so it passes.
2. **Clues:** about 1.5 km, about 12 km/h, evening rush, not a weekend.
3. **Odd one?** It is compared with other rides that started between 17:00 and 18:00.
4. **File:** it goes in the `trips` drawer.
5. **Show:** it is counted in the 17h bar on the chart.

## Words to know

| Word | Meaning |
|---|---|
| CSV | A list where commas separate the details |
| Pipeline | Steps done one after another |
| Database | An organised store you can ask questions |
| Backend | The part you don't see that does the work |
| Frontend | The page you see |
| API | The list of questions the backend can answer |
| Outlier | Something very different from the rest |

## How to read the code

Go in the order of the steps above. In each file, read the comment at the top first, then look for the function names. Don't try to understand every line on the first pass.
