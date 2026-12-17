"""HAND-WRITTEN ALGORITHM 1: streaming speed-anomaly detector.

Problem: "normal" speed depends on the hour. 45 km/h is ordinary at 4 am and
unusual at 5 pm, so one fixed limit is not enough. Each trip is compared with
others from the same hour using the median and MAD (median absolute deviation),
which extreme values barely affect, unlike mean and standard deviation.

Instead of sorting over a million speeds, each hour gets a fixed histogram.
No sorted(), statistics, numpy or pandas.

Pseudo-code
    for each trip:  hist[hour][bin(ln speed)] += 1
    for each hour:
        m = first bin where the running count reaches half the total
        r = 0; covered = hist[m]
        while covered < total / 2:
            r += 1; covered += hist[m - r] + hist[m + r]
        MAD = r bins
    anomaly if 0.6745 * |bin(speed) - m| / MAD > 3.5

Time:  O(n) to build + O(G * B) to summarise + O(1) per check
Space: O(G * B), G = 24 hours, B = 2000 bins (independent of n)
"""
from math import floor, log

MIN_LOG = log(0.01)
MAX_LOG = log(200)


class OutlierDetector:
    def __init__(self, groups=24, bins=2000, threshold=3.5):
        self.bins = bins
        self.threshold = threshold
        self.width = (MAX_LOG - MIN_LOG) / bins
        self.histograms = [[0] * bins for _ in range(groups)]
        self.stats = None

    def _bin_of(self, speed):
        # Speed is right-skewed; the logarithm makes it roughly symmetric
        index = floor((log(speed) - MIN_LOG) / self.width)
        if index < 0:
            return 0
        return self.bins - 1 if index >= self.bins else index

    def add(self, group, speed):
        self.histograms[group][self._bin_of(speed)] += 1
        self.stats = None

    def finalise(self):
        self.stats = []
        for hist in self.histograms:
            total = 0
            for count in hist:
                total += count
            if total == 0:
                self.stats.append(None)
                continue

            median, running = 0, hist[0]
            while running < total / 2:
                median += 1
                running += hist[median]

            radius, covered = 0, hist[median]
            while covered < total / 2:
                radius += 1
                if median - radius >= 0:
                    covered += hist[median - radius]
                if median + radius < self.bins:
                    covered += hist[median + radius]

            self.stats.append((median, radius if radius > 0 else 1))

    def is_anomaly(self, group, speed):
        if self.stats is None:
            self.finalise()
        if self.stats[group] is None:
            return False
        median, mad = self.stats[group]
        return 0.6745 * abs(self._bin_of(speed) - median) / mad > self.threshold
