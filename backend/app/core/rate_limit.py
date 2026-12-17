import time
from collections import defaultdict, deque

from fastapi import Request, status

from app.core.exceptions import AppError


class SlidingWindowRateLimiter:
    """Lightweight per-key in-memory sliding-window rate limiter."""

    def __init__(self, *, max_requests: int, window_seconds: int) -> None:
        self._max_requests = max_requests
        self._window_seconds = window_seconds
        self._buckets: dict[str, deque[float]] = defaultdict(deque)

    def check(self, key: str) -> None:
        now = time.monotonic()
        cutoff = now - self._window_seconds
        bucket = self._buckets[key]
        while bucket and bucket[0] < cutoff:
            bucket.popleft()
        if len(bucket) >= self._max_requests:
            raise AppError(
                code="RATE_LIMIT_EXCEEDED",
                message="Too many requests. Please try again shortly.",
                status_code=status.HTTP_429_TOO_MANY_REQUESTS,
            )
        bucket.append(now)


def client_rate_key(request: Request, prefix: str) -> str:
    host = request.client.host if request.client else "unknown"
    return f"{prefix}:{host}"
