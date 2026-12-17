"""HAND-WRITTEN ALGORITHM 2: top-K selection with a min-heap.

Ranks the busiest pickup -> drop-off routes without sorted() or heapq.

Pseudo-code
    heap = empty min-heap
    for item in items:
        if size(heap) < k:            push(item)
        elif item > heap.root:        root = item; sift_down(0)
    pop everything, filling the result from the back (largest ends up first)

Time:  O(n log k)    Space: O(k)
"""


def top_k(items, k, score):
    heap = []

    def swap(a, b):
        heap[a], heap[b] = heap[b], heap[a]

    def sift_up(i):
        """Moves a new leaf up while it is smaller than its parent."""
        while i > 0:
            parent = (i - 1) // 2
            if score(heap[i]) >= score(heap[parent]):
                break
            swap(i, parent)
            i = parent

    def sift_down(i, size):
        """Moves a node down while one of its children is smaller."""
        while True:
            left, right, smallest = 2 * i + 1, 2 * i + 2, i
            if left < size and score(heap[left]) < score(heap[smallest]):
                smallest = left
            if right < size and score(heap[right]) < score(heap[smallest]):
                smallest = right
            if smallest == i:
                return
            swap(i, smallest)
            i = smallest

    if k <= 0:
        return []
    for item in items:
        if len(heap) < k:
            heap.append(item)
            sift_up(len(heap) - 1)
        elif score(item) > score(heap[0]):
            heap[0] = item
            sift_down(0, len(heap))

    result = [None] * len(heap)
    for size in range(len(heap), 0, -1):
        result[size - 1] = heap[0]
        heap[0] = heap[size - 1]
        sift_down(0, size - 1)
    return result
