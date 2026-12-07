"""IST clock, the Mon-Fri 09:30-18:00 send window, working days, sheet timestamps."""
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

IST = ZoneInfo("Asia/Kolkata")
OPEN, CLOSE = time(9, 30), time(18, 0)
WINDOW_SECONDS = 8.5 * 3600
STAMP = "%Y-%m-%d %H:%M"


def now_ist():
    return datetime.now(IST)


def fmt(dt):
    return dt.astimezone(IST).strftime(STAMP)


def parse(text):
    """Parse a sheet timestamp; None if blank or unreadable."""
    try:
        return datetime.strptime(text.strip(), STAMP).replace(tzinfo=IST)
    except ValueError:
        return None


def is_working_day(dt):
    return dt.weekday() < 5


def in_window(dt):
    return is_working_day(dt) and OPEN <= dt.time() < CLOSE


def add_working_days(dt, days):
    while days > 0:
        dt += timedelta(days=1)
        days -= is_working_day(dt)
    return dt


def next_open(dt):
    """dt itself if the window is open, else the next moment it opens."""
    if in_window(dt):
        return dt
    if not (is_working_day(dt) and dt.time() < OPEN):
        dt = add_working_days(dt, 1)
    return datetime.combine(dt.date(), OPEN, IST)


def window_clock(dt):
    """Seconds of send window elapsed since Monday 2024-01-01: a clock that stops when it is shut."""
    weeks, day = divmod((dt.date() - datetime(2024, 1, 1).date()).days, 7)
    today = (dt - datetime.combine(dt.date(), OPEN, IST)).total_seconds()
    today = min(max(today, 0), WINDOW_SECONDS) if day < 5 else 0
    return (weeks * 5 + min(day, 5)) * WINDOW_SECONDS + today


def add_window_seconds(dt, seconds):
    """The moment when `seconds` more of open window will have passed."""
    dt = next_open(dt)
    while True:
        left = (datetime.combine(dt.date(), CLOSE, IST) - dt).total_seconds()
        if seconds < left:
            return dt + timedelta(seconds=seconds)
        seconds -= left
        dt = next_open(datetime.combine(dt.date(), CLOSE, IST))
