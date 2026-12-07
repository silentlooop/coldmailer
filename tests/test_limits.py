import json
import unittest
from datetime import timedelta
from unittest import mock

import timing
from ratelimit import Limiter, TokenBucket
from state import State, file_lock
from tests.fakes import MON, Case, at


class Timing(unittest.TestCase):
    def test_window(self):
        for text, expected in [("2026-12-07 09:29", False), ("2026-12-07 09:30", True),
                               ("2026-12-11 17:59", True), ("2026-12-11 18:00", False),
                               ("2026-12-12 12:00", False), ("2026-12-13 12:00", False)]:
            self.assertEqual(timing.in_window(at(text)), expected, text)

    def test_next_open(self):
        for text, expected in [("2026-12-07 08:00", "2026-12-07 09:30"), ("2026-12-07 11:00", "2026-12-07 11:00"),
                               ("2026-12-07 18:00", "2026-12-08 09:30"), ("2026-12-11 19:00", "2026-12-14 09:30"),
                               ("2026-12-12 08:00", "2026-12-14 09:30")]:
            self.assertEqual(timing.next_open(at(text)), at(expected), text)

    def test_working_days(self):
        self.assertEqual(timing.add_working_days(MON, 4), at("2026-12-11 10:00"))
        self.assertEqual(timing.add_working_days(MON, 5), at("2026-12-14 10:00"))
        self.assertEqual(timing.add_working_days(at("2026-12-12 10:00"), 1), at("2026-12-14 10:00"))
        self.assertEqual(timing.add_working_days(MON, 0), MON)

    def test_window_clock(self):
        def gap(a, b):
            return timing.window_clock(at(b)) - timing.window_clock(at(a))
        self.assertEqual(gap("2026-12-07 10:00", "2026-12-07 10:05"), 300)
        self.assertEqual(gap("2026-12-07 18:00", "2026-12-08 09:30"), 0)
        self.assertEqual(gap("2026-12-11 17:59", "2026-12-14 09:31"), 120)
        self.assertEqual(timing.add_window_seconds(at("2026-12-11 17:59"), 120), at("2026-12-14 09:31"))

    def test_timestamps(self):
        self.assertEqual(timing.parse(timing.fmt(MON)), MON)
        self.assertIsNone(timing.parse(""))
        self.assertIsNone(timing.parse("yesterday"))


class Bucket(unittest.TestCase):
    def test_burst_capped_at_capacity(self):
        bucket = TokenBucket(2, 1 / 300, 0, 0)
        bucket.refill(1_000_000)
        self.assertEqual([bucket.try_consume() for _ in range(3)], [True, True, False])

    def test_fractional_refill_and_wait(self):
        bucket = TokenBucket(2, 1 / 300, 0, 0)
        bucket.refill(150)
        self.assertAlmostEqual(bucket.tokens, 0.5)
        self.assertFalse(bucket.try_consume())
        self.assertAlmostEqual(bucket.seconds_until_available(), 150)
        bucket.refill(300)
        self.assertTrue(bucket.try_consume())

    def test_clock_going_backwards_adds_nothing(self):
        bucket = TokenBucket(2, 1, 0, 100)
        bucket.refill(50)
        self.assertEqual(bucket.tokens, 0)

    def test_round_trip(self):
        bucket = TokenBucket(2, 1 / 300, 1.25, 99)
        self.assertEqual(TokenBucket.from_dict(json.loads(json.dumps(bucket.to_dict()))).to_dict(),
                         bucket.to_dict())


class TwoBuckets(Case):
    def drain(self, now=MON):
        limiter = Limiter(self.cfg, now)
        while limiter.pace.try_consume():
            pass
        return limiter

    def test_pace_refill_pauses_outside_window_and_weekend(self):
        limiter = self.drain(at("2026-12-11 18:00"))
        limiter.refill(at("2026-12-14 09:30"))
        self.assertEqual(limiter.pace.tokens, 0)
        limiter.refill(at("2026-12-14 09:35"))
        self.assertAlmostEqual(limiter.pace.tokens, 1)

    def test_daily_resets_on_next_working_day_only(self):
        limiter = Limiter(self.cfg, at("2026-12-11 10:00"))
        limiter.daily.tokens = 0
        for text in ("2026-12-11 17:00", "2026-12-12 10:00", "2026-12-13 10:00"):
            limiter.refill(at(text))
            self.assertEqual(limiter.daily.tokens, 0, text)
        self.assertEqual(limiter.next_available(at("2026-12-13 10:00")), at("2026-12-14 09:30"))
        limiter.refill(at("2026-12-14 00:01"))
        self.assertEqual(limiter.daily.tokens, 15)

    def test_both_needed_and_no_leak(self):
        limiter = self.drain()
        self.assertFalse(limiter.try_take())
        self.assertEqual(limiter.daily.tokens, 15)
        limiter = Limiter(self.cfg, MON)
        limiter.daily.tokens = 0
        self.assertFalse(limiter.try_take())
        self.assertEqual(limiter.pace.tokens, 2)

    def test_config_beats_saved_state(self):
        limiter = Limiter(self.cfg, MON)
        limiter.daily.tokens = 5  # 10 used today
        self.cfg.daily_limit, self.cfg.pace_burst, self.cfg.pace_refill_seconds = 25, 1, 60
        loaded = Limiter(self.cfg, MON, limiter.to_dict())
        self.assertEqual((loaded.daily.tokens, loaded.daily.capacity), (15, 25))
        self.assertEqual((loaded.pace.tokens, loaded.pace.refill_rate_per_sec), (1, 1 / 60))
        self.cfg.daily_limit = 8
        self.assertEqual(Limiter(self.cfg, MON, limiter.to_dict()).daily.tokens, 0)

    def test_state_file_round_trip(self):
        limiter = Limiter(self.cfg, MON)
        limiter.try_take()
        self.state(limiter=limiter.to_dict())
        loaded = Limiter(self.cfg, MON, self.state()["limiter"])
        self.assertEqual(loaded.to_dict(), limiter.to_dict())

    def test_failed_save_keeps_the_old_file(self):
        state = self.state(value=1)
        state["value"] = 2
        with mock.patch("state.os.replace", side_effect=OSError), self.assertRaises(OSError):
            state.save()
        self.assertEqual(self.state()["value"], 1)

    def test_corrupt_state_is_not_silently_reset(self):
        self.cfg.state_file.write_text("{")
        with self.assertRaises(ValueError):
            State(self.cfg.state_file)

    def test_lock_blocks_overlap(self):
        with file_lock(self.dir / "l") as first, file_lock(self.dir / "l") as second:
            self.assertEqual((first, second), (True, False))


class TickPacing(Case):
    """Rate limits as seen from tick(), one separate run at a time."""

    def setUp(self):
        super().setUp()
        self.no_jitter()
        self.cfg.max_new_per_company_per_day = 100
        self.load(*[self.contact(f"p{i}@acme.com") for i in range(40)])

    def run_minutes(self, start, minutes, step=3):
        for m in range(0, minutes, step):
            self.tick(start + timedelta(minutes=m))
        return len(self.sender.sent)

    def test_burst_then_one_per_five_minutes(self):
        self.assertEqual([self.tick() for _ in range(3)], ["sent", "sent", "waiting"])
        self.assertEqual(self.tick(MON + timedelta(seconds=299)), "waiting")
        self.assertEqual(self.tick(MON + timedelta(seconds=300)), "sent")

    def test_daily_limit_holds_until_next_working_day(self):
        friday = at("2026-12-11 09:30")
        self.assertEqual(self.run_minutes(friday, 8 * 60), 15)
        self.assertEqual(self.tick(at("2026-12-12 12:00")), "waiting")
        self.assertEqual(self.tick(at("2026-12-14 09:30")), "sent")

    def test_raised_daily_limit_takes_effect_same_day(self):
        self.run_minutes(at("2026-12-07 09:30"), 4 * 60)
        self.cfg.daily_limit = 16
        self.assertEqual(self.tick(at("2026-12-07 14:00")), "sent")
        self.assertEqual(self.tick(at("2026-12-07 15:00")), "waiting")

    def test_outside_window(self):
        for text in ("2026-12-07 09:29", "2026-12-07 18:00", "2026-12-12 12:00"):
            self.assertEqual(self.tick(at(text)), "waiting")
        self.assertEqual(self.sender.sent, [])

    def test_token_and_pending_record_saved_before_send(self):
        def check():
            state = self.state()
            self.assertEqual(state["limiter"]["pace"]["tokens"], 1)
            self.assertEqual(state["limiter"]["daily"]["tokens"], 14)
            self.assertEqual(state["pending"][0]["stage"], "sent")
            self.checked = True
        self.sender.on_send = check
        self.tick()
        self.assertTrue(self.checked)
        self.assertEqual(self.state()["pending"], [])


class Jitter(Case):
    def test_next_send_waits_for_jitter(self):
        self.load(self.contact(), self.contact("b@acme.com"))
        with mock.patch("run.random.uniform", return_value=90) as uniform:
            self.tick()
            uniform.assert_called_with(30, 120)
            self.assertEqual(self.tick(MON + timedelta(seconds=89)), "waiting")
            self.assertEqual(self.tick(MON + timedelta(seconds=90)), "sent")
