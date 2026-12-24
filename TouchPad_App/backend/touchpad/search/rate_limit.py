import time
from collections import deque
from collections.abc import Callable
from threading import Lock


class RateLimiter:
    """Allows each client a number of searches in any one-minute stretch. Held in memory."""

    def __init__(self, per_minute: int, clock: Callable[[], float] = time.monotonic):
        self._per_minute = per_minute
        self._clock = clock
        self._recent: dict[str, deque[float]] = {}
        self._lock = Lock()

    def allow(self, client: str) -> bool:
        with self._lock:
            now = self._clock()
            for key, times in list(self._recent.items()):
                while times and times[0] <= now - 60:
                    times.popleft()
                if not times:
                    del self._recent[key]
            times = self._recent.setdefault(client, deque())
            if len(times) >= self._per_minute:
                return False
            times.append(now)
            return True
