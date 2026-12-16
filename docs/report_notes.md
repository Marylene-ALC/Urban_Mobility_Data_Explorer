# Report notes (source material for the 2-3 page PDF)

## Cleaning rules and assumptions
Excluded: wrong column count, missing value, duplicate ID, duplicate trip, vendor
not 1 or 2, invalid timestamp, drop-off not after pickup, passengers outside 1-6,
coordinates outside the NYC box, duration under 1 min or over 3 h, distance under
100 m, speed over 120 km/h, store flag not Y/N.

Flagged but kept: speed over 80 or under 2 km/h, distance over 40 km, duration
differing from the timestamps by over 2 s, unusual speed for that hour.

Thresholds are our judgement calls and are set in `backend/config.py`.
Timestamps are treated as New York local time.

## Derived features
| Feature | Why |
|---|---|
| distance_km | not in the data; needed for filtering and speed |
| speed_kmh | proxy for congestion |
| time_of_day | compares rush hours with other periods |
| day_of_week, is_weekend | separates commuting from leisure patterns |

## Schema and trade-offs
- `vendors`, `zones`, `trips`. Each zone's position and label is stored once.
- Derived columns are stored (some redundancy) so queries are simple and indexable.
- A 0.01 degree grid is simple but ignores neighbourhood borders.
- Aggregates are computed live: always correct, slower on the full dataset.

## Algorithms
Pseudo-code and complexity are in the header comments of
`backend/algorithms/outlier_detector.py` (O(n + G*B) time, O(G*B) space) and
`backend/algorithms/top_k.py` (O(n log k) time, O(k) space).

## Still to write (needs your real results)
- Data challenges, with counts printed by `the cleaning step`
- One unexpected observation
- Three insights, each with a screenshot and interpretation
- Reflection and future work
