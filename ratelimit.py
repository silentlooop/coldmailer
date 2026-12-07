"""Token bucket, and the pacing + daily pair that every email must pass."""
import math

import timing

EPSILON = 1e-6  # absorbs float rounding, e.g. 300 * (1 / 300)


class TokenBucket:
    """Never reads a clock: the caller passes `now` in seconds."""

    def __init__(self, capacity, refill_rate_per_sec, tokens, last_refill_ts):
        self.capacity = capacity
        self.refill_rate_per_sec = refill_rate_per_sec
        self.tokens = min(capacity, tokens)
        self.last_refill_ts = last_refill_ts

    def refill(self, now):
        elapsed = max(0, now - self.last_refill_ts)
        self.tokens = min(self.capacity, self.tokens + elapsed * self.refill_rate_per_sec)
        self.last_refill_ts = now

    def try_consume(self, n=1):
        if self.seconds_until_available(n) > 0:
            return False
        self.tokens = max(0, self.tokens - n)
        return True

    def seconds_until_available(self, n=1):
        missing = n - self.tokens
        if missing <= EPSILON:
            return 0.0
        if n > self.capacity or not self.refill_rate_per_sec:
            return math.inf
        return missing / self.refill_rate_per_sec

    def to_dict(self):
        return dict(vars(self))

    @classmethod
    def from_dict(cls, data):
        return cls(**data)


class Limiter:
    """Pacing bucket (refills on window time only) + daily bucket (full each working day)."""

    def __init__(self, cfg, now, saved=None):
        clock, rate = timing.window_clock(now), 1 / cfg.pace_refill_seconds
        if saved:
            self.pace = TokenBucket.from_dict(saved["pace"])
            self.daily = TokenBucket.from_dict(saved["daily"])
            self.last_refill_date = saved["last_refill_date"]
            # .env wins over saved state. Changing DAILY_LIMIT keeps today's usage counted.
            self.pace = TokenBucket(cfg.pace_burst, rate, self.pace.tokens, self.pace.last_refill_ts)
            left = max(0, self.daily.tokens + cfg.daily_limit - self.daily.capacity)
            self.daily = TokenBucket(cfg.daily_limit, 0, left, self.daily.last_refill_ts)
        else:
            self.pace = TokenBucket(cfg.pace_burst, rate, cfg.pace_burst, clock)
            self.daily = TokenBucket(cfg.daily_limit, 0, cfg.daily_limit, now.timestamp())
            self.last_refill_date = ""
        self.refill(now)

    def refill(self, now):
        self.pace.refill(timing.window_clock(now))
        today = now.date().isoformat()
        if timing.is_working_day(now) and today > self.last_refill_date:
            self.daily.tokens = self.daily.capacity
            self.daily.last_refill_ts = now.timestamp()
            self.last_refill_date = today

    def try_take(self):
        """Take one token from both buckets, or from neither."""
        if self.pace.seconds_until_available() or self.daily.seconds_until_available():
            return False
        return self.pace.try_consume() and self.daily.try_consume()

    def next_available(self, now):
        """When both buckets will have a token (`now` if they already do)."""
        wait = self.pace.seconds_until_available()
        when = timing.add_window_seconds(now, wait) if wait else now
        if self.daily.seconds_until_available():
            tomorrow = timing.add_working_days(now, 1).replace(hour=0, minute=0, second=0)
            when = max(when, timing.next_open(tomorrow))
        return when

    def to_dict(self):
        return {"pace": self.pace.to_dict(), "daily": self.daily.to_dict(),
                "last_refill_date": self.last_refill_date}
