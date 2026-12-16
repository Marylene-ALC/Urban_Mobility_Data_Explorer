import unittest

from algorithms.outlier_detector import OutlierDetector
from algorithms.top_k import top_k
from pipeline.features import haversine_km
from pipeline.validate import parse_timestamp, validate
from services.filters import BadRequest, build_where

GOOD = ("id2875421,2,2016-03-14 17:24:55,2016-03-14 17:32:30,1,-73.982154846191406,"
        "40.767936706542969,-73.964630126953125,40.765602111816406,N,455").split(",")


def with_field(index, value):
    row = list(GOOD)
    row[index] = value
    return row


class PipelineTests(unittest.TestCase):
    def test_real_row_is_accepted(self):
        trip, _, reason = validate(GOOD)
        self.assertIsNone(reason)
        self.assertEqual(trip["time_of_day"], "evening_rush")
        self.assertAlmostEqual(float(trip["distance_km"]), 1.5, delta=0.05)

    def test_bad_rows_are_rejected(self):
        for index, value, expected in [
            (4, "0", "invalid_passenger_count"), (5, "0", "coordinates_outside_nyc"),
            (10, "5", "duration_too_short"), (1, "", "missing_value"),
        ]:
            self.assertEqual(validate(with_field(index, value))[2], expected)

    def test_impossible_dates(self):
        self.assertIsNone(parse_timestamp("2016-02-30 10:00:00"))
        self.assertIsNotNone(parse_timestamp("2016-02-29 10:00:00"))

    def test_haversine_one_degree(self):
        self.assertAlmostEqual(haversine_km(40, -74, 41, -74), 111.19, delta=0.1)

    def test_outlier_detector(self):
        detector = OutlierDetector()
        for i in range(1000):
            detector.add(8, 10 + i % 10)
        self.assertFalse(detector.is_anomaly(8, 14))
        self.assertTrue(detector.is_anomaly(8, 100))
        self.assertFalse(detector.is_anomaly(3, 100))  # no data for that hour

    def test_top_k_matches_full_sort(self):
        data = [(i * 7919) % 503 for i in range(500)]
        self.assertEqual(top_k(data, 10, lambda x: x), sorted(data, reverse=True)[:10])
        self.assertEqual(top_k([2, 1], 5, lambda x: x), [2, 1])

    def test_filters(self):
        where, params = build_where({"minDistance": "2", "endDate": "2016-03-31"})
        self.assertEqual(where.count("%s"), 2)
        self.assertEqual(params, [2, "2016-04-01"])
        with self.assertRaises(BadRequest):
            build_where({"vendor": "1; DROP TABLE trips"})
        with self.assertRaises(BadRequest):
            build_where({"startDate": "2016-99-99"})


if __name__ == "__main__":
    unittest.main()
