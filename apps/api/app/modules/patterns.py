"""Looks for associations between how days felt and what happened on them.

Small personal data sets find "patterns" in pure noise very easily, so this is
deliberately hard to impress: rank correlation (no outlier can carry a result),
significance on the number of effectively independent days (consecutive days
resemble each other), and a false-discovery limit over everything tested.
A finding is a hypothesis to test, never a cause.

ponytail: monotonic relations only; a "best in the middle" curve is not detected.
"""

import math
from dataclasses import dataclass
from datetime import date, timedelta

Series = dict[date, float]

MIN_DAYS = 21
MIN_RHO = 0.25
# An outfit or garment needs this many days with, and without, it.
MIN_WORN_DAYS = 5
FALSE_DISCOVERY_RATE = 0.1

OUTCOMES = {"mood": "Mood", "energy": "Energy", "focus": "Focus", "stress": "Stress"}
# factor -> (what "more" of it means, how many days later it may still matter)
FACTORS: dict[str, tuple[str, tuple[int, ...]]] = {
    "sleep_hours": ("you slept more", (0, 1)),
    "busy_hours": ("your calendar was fuller", (0, 1, 2)),
    "training_sets": ("you trained more", (0, 1, 2)),
    "calories": ("you ate more", (0, 1, 2)),
    "protein_g": ("you ate more protein", (0, 1, 2)),
    "water_units": ("you drank more water", (0, 1, 2)),
    "veg_fruit_units": ("you ate more fruit and vegetables", (0, 1, 2)),
    "temperature_c": ("it was warmer", (0,)),
    "daylight_hours": ("there was more daylight", (0,)),
    "sunshine_hours": ("there was more sunshine", (0,)),
    "rain_mm": ("it rained more", (0,)),
}
_WHEN = {0: "on days when", 1: "the day after", 2: "two days after"}


@dataclass
class Finding:
    outcome: str
    factor: str
    lag_days: int
    text: str
    strength: float
    p_value: float
    days: int
    high_average: float
    high_days: int
    low_average: float
    low_days: int


def ranks(values: list[float]) -> list[float]:
    """Ranks from 1, with ties sharing their average rank."""
    order = sorted(range(len(values)), key=values.__getitem__)
    result = [0.0] * len(values)
    start = 0
    while start < len(order):
        end = start
        while end + 1 < len(order) and values[order[end + 1]] == values[order[start]]:
            end += 1
        for position in range(start, end + 1):
            result[order[position]] = (start + end) / 2 + 1
        start = end + 1
    return result


def correlation(a: list[float], b: list[float]) -> float:
    """Pearson correlation; 0 when either side never varies."""
    mean_a, mean_b = sum(a) / len(a), sum(b) / len(b)
    da, db = [x - mean_a for x in a], [y - mean_b for y in b]
    scale = math.sqrt(sum(x * x for x in da) * sum(y * y for y in db))
    return sum(x * y for x, y in zip(da, db, strict=True)) / scale if scale else 0.0


def _persistence(days: list[date], values: list[float]) -> float:
    """How much a day resembles the day before it."""
    by_day = dict(zip(days, values, strict=True))
    pairs = [
        (value, by_day[day + timedelta(days=1)])
        for day, value in by_day.items()
        if day + timedelta(days=1) in by_day
    ]
    return correlation([x for x, _ in pairs], [y for _, y in pairs]) if len(pairs) > 2 else 0.0


def _compare(
    outcome: str, factor: str, what: str, lag: int, felt: Series, cause: Series
) -> Finding | None:
    days = sorted(day for day in felt if day - timedelta(days=lag) in cause)
    if len(days) < MIN_DAYS:
        return None
    y = [felt[day] for day in days]
    x = [cause[day - timedelta(days=lag)] for day in days]
    if len(set(x)) < 2 or len(set(y)) < 2:
        return None
    rank_x, rank_y = ranks(x), ranks(y)
    rho = correlation(rank_x, rank_y)
    # Bartlett: runs of similar days carry less evidence than independent ones.
    shared = max(0.0, _persistence(days, rank_x) * _persistence(days, rank_y))
    effective = max(4.0, len(days) * (1 - shared) / (1 + shared))
    z = math.atanh(max(-0.999999, min(0.999999, rho))) * math.sqrt((effective - 3) / 1.06)
    middle = sorted(x)[len(x) // 2]
    # Ties at the median go to whichever side keeps both groups populated.
    split = [value > middle for value in x]
    if not any(split):
        split = [value >= middle for value in x]
    high = [value for value, is_high in zip(y, split, strict=True) if is_high]
    low = [value for value, is_high in zip(y, split, strict=True) if not is_high]
    direction = "higher" if rho > 0 else "lower"
    return Finding(
        outcome=outcome,
        factor=factor,
        lag_days=lag,
        text=f"{OUTCOMES[outcome]} tends to be {direction} {_WHEN[lag]} {what}.",
        strength=round(rho, 2),
        p_value=math.erfc(abs(z) / math.sqrt(2)),
        days=len(days),
        high_average=round(sum(high) / len(high), 1),
        high_days=len(high),
        low_average=round(sum(low) / len(low), 1),
        low_days=len(low),
    )


def find_patterns(
    outcomes: dict[str, Series], factors: dict[str, Series], worn: dict[str, Series] | None = None
) -> tuple[int, list[Finding]]:
    """How many pairs were tried, and the findings that survive, strongest first.

    `worn` maps the name of an outfit or garment to 1/0 for each day the outfit is known.
    """
    causes = {name: (*info, factors.get(name, {})) for name, info in FACTORS.items()}
    seen: list[Series] = []
    for name, series in (worn or {}).items():
        days = sum(series.values())
        # A garment worn only as part of one outfit would repeat that outfit's result.
        if min(days, len(series) - days) >= MIN_WORN_DAYS and series not in seen:
            seen.append(series)
            causes[f"wore:{name}"] = (f"you wore {name}", (0,), series)
    tested = [
        found
        for outcome in OUTCOMES
        for factor, (what, lags, series) in causes.items()
        for lag in lags
        if (found := _compare(outcome, factor, what, lag, outcomes.get(outcome, {}), series))
    ]
    # Benjamini-Hochberg over everything tried, not just what looked good.
    tested.sort(key=lambda item: item.p_value)
    passed = 0
    for position, item in enumerate(tested, start=1):
        if item.p_value <= FALSE_DISCOVERY_RATE * position / len(tested):
            passed = position
    best: dict[tuple[str, str], Finding] = {}
    for item in tested[:passed]:
        if abs(item.strength) >= MIN_RHO:
            best.setdefault((item.outcome, item.factor), item)
    return len(tested), sorted(best.values(), key=lambda item: -abs(item.strength))
