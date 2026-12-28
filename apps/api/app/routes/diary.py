"""Diary: entries the user makes — a few ratings plus an ordinary page for the text.

Everything else about a day (calendar, training, food, outfit) is read from the
modules that already own it, so recording a day costs nothing but the reflection.
"""

import datetime as dt
import logging
from collections.abc import Iterable
from typing import Annotated
from uuid import UUID
from zoneinfo import ZoneInfo

import httpx
from fastapi import APIRouter, Depends, HTTPException, Query
from pydantic import BaseModel, ConfigDict, Field
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_async_session
from app.dependencies import get_current_user
from app.models import (
    Calendar,
    DiaryEntry,
    FoodDailyExtras,
    MealLog,
    Page,
    SetEntry,
    User,
    UserSettings,
    WardrobeGarment,
    WardrobeOutfit,
    WardrobeOutfitGarment,
    WorkoutSession,
)
from app.modules import patterns
from app.routes import wardrobe
from app.routes.calendar import _as_utc, delete_event, get_events
from app.routes.notes import PageAppendContent, _plain_text, append_page_content
from app.routes.settings import _get_or_create_settings
from app.routes.wardrobe_ai import locate

logger = logging.getLogger(__name__)
router = APIRouter(prefix="/api/diary", tags=["diary"])

# Someone writing at 01:00 is still talking about the day that just ended.
DAY_ENDS_AT_HOUR = 4
RATINGS = ("mood", "energy", "focus", "stress")
FELT = (*RATINGS, "sleep_hours")
WEATHER_HISTORY_DAYS = 92

Rating = Annotated[int, Field(ge=1, le=5)]


class EntryPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    mood: Rating | None = Field(default=None, description="1 low, 5 great")
    energy: Rating | None = Field(default=None, description="1 drained, 5 full of energy")
    focus: Rating | None = Field(default=None, description="1 scattered, 5 sharp")
    stress: Rating | None = Field(default=None, description="1 calm, 5 very stressed")
    sleep_hours: float | None = Field(
        default=None, ge=0, le=24, description="Hours slept the night before this day"
    )
    place: str | None = Field(
        default=None,
        max_length=200,
        description="Town the user was in that day, for its weather, e.g. Visby or "
        "'Visby, Sweden'. Applies to the whole day. Only when it was not their usual city; "
        "null goes back to that",
    )
    text: str | None = Field(
        default=None,
        max_length=20_000,
        description="Plain text added to the end of the entry; each line is a paragraph",
    )


class EntryCreate(EntryPatch):
    date: dt.date | None = Field(
        default=None, description="The day it is about; today when left out"
    )


class OutfitChoice(BaseModel):
    outfit_id: UUID | None


class Weather(BaseModel):
    # The town that was found, so a wrong match shows.
    place: str = ""
    min_c: float
    max_c: float
    rain_mm: float
    daylight_hours: float
    sunshine_hours: float
    weather_code: int


class DayEvent(BaseModel):
    title: str
    icon: str | None
    start_at: dt.datetime
    end_at: dt.datetime
    all_day: bool


class DayOutfit(BaseModel):
    id: str
    name: str
    garments: list[str]


class Observations(BaseModel):
    """What the rest of the app already knows about a day. None means not recorded."""

    events: list[DayEvent] = Field(default_factory=list)
    busy_hours: float = 0
    workouts: list[str] = Field(default_factory=list)
    training_sets: int = 0
    meals_logged: int = 0
    calories: float | None = None
    protein_g: float | None = None
    water_units: int | None = None
    veg_fruit_units: int | None = None
    outfits: list[DayOutfit] = Field(default_factory=list)


class EntrySummary(BaseModel):
    id: str
    date: dt.date
    created_at: dt.datetime
    mood: int | None
    energy: int | None
    focus: int | None
    stress: int | None
    sleep_hours: float | None
    place: str | None
    excerpt: str


class DayEntry(EntrySummary):
    text: str


class EntryResponse(DayEntry):
    content: dict[str, object]


class DayResponse(BaseModel):
    date: dt.date
    entries: list[DayEntry]
    observations: Observations
    weather: Weather | None = None
    # Where the user was; null means their usual city, weather_city.
    place: str | None = None
    weather_city: str = ""


class FindingResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    outcome: str
    factor: str
    lag_days: int
    text: str
    strength: float
    days: int
    high_average: float
    high_days: int
    low_average: float
    low_days: int


class PatternsResponse(BaseModel):
    recorded_days: int
    needed_days: int = patterns.MIN_DAYS
    tested: int
    findings: list[FindingResponse]
    note: str = "Associations, not causes. Up to about 1 in 10 of the patterns shown can be chance."


# ── Days ─────────────────────────────────────────────────────────────


def _now(zone: ZoneInfo) -> dt.datetime:
    return dt.datetime.now(zone)


def resolve_day(value: str, zone: ZoneInfo) -> dt.date:
    if value == "today":
        return (_now(zone) - dt.timedelta(hours=DAY_ENDS_AT_HOUR)).date()
    try:
        day = dt.date.fromisoformat(value)
    except ValueError:
        raise HTTPException(422, "Use a date like 2026-12-28, or today") from None
    if day > _now(zone).date():
        raise HTTPException(422, "That day has not happened yet")
    return day


async def _entries(
    user: User, session: AsyncSession, first: dt.date, last: dt.date
) -> list[tuple[DiaryEntry, Page]]:
    rows = await session.execute(
        select(DiaryEntry, Page)
        .join(Page, Page.id == DiaryEntry.page_id)
        .where(
            DiaryEntry.user_id == user.id,
            DiaryEntry.date >= first,
            DiaryEntry.date <= last,
            Page.deleted_at.is_(None),
        )
        .order_by(DiaryEntry.date.desc(), DiaryEntry.created_at.desc())
    )
    return [(entry, page) for entry, page in rows]


async def _entry(entry_id: UUID, user: User, session: AsyncSession) -> tuple[DiaryEntry, Page]:
    entry = await session.get(DiaryEntry, str(entry_id))
    page = await session.get(Page, str(entry_id)) if entry else None
    if entry is None or page is None or entry.user_id != user.id or page.deleted_at is not None:
        raise HTTPException(404, "Diary entry not found")
    return entry, page


# ── Observations ─────────────────────────────────────────────────────


def _local_day(value: dt.datetime, zone: ZoneInfo) -> dt.date:
    moment = _as_utc(value)
    # Entries logged without a time are stored as midnight UTC of their date.
    return moment.date() if moment.time() == dt.time() else moment.astimezone(zone).date()


def _covered_hours(spans: Iterable[tuple[dt.datetime, dt.datetime]]) -> float:
    """Total time covered; overlapping events count once."""
    total = 0.0
    reached: dt.datetime | None = None
    for start, end in sorted(spans):
        begin = max(start, reached) if reached else start
        if end > begin:
            total += (end - begin).total_seconds()
            reached = end
    return round(total / 3600, 2)


async def observe(
    user: User, first: dt.date, last: dt.date, zone: ZoneInfo, session: AsyncSession
) -> dict[dt.date, Observations]:
    days = {
        first + dt.timedelta(days=offset): Observations()
        for offset in range((last - first).days + 1)
    }
    # One day of slack on both sides: rows are filtered by their local day below.
    since = dt.datetime.combine(first - dt.timedelta(days=1), dt.time(), dt.UTC)
    until = dt.datetime.combine(last + dt.timedelta(days=2), dt.time(), dt.UTC)

    outfits = {
        row.id: DayOutfit(id=row.id, name=row.name, garments=[])
        for row in await session.scalars(
            select(WardrobeOutfit).where(WardrobeOutfit.user_id == user.id)
        )
    }
    for outfit_id, garment in await session.execute(
        select(WardrobeOutfitGarment.outfit_id, WardrobeGarment.name)
        .join(WardrobeGarment, WardrobeGarment.id == WardrobeOutfitGarment.garment_id)
        .where(WardrobeGarment.user_id == user.id)
        .order_by(WardrobeGarment.name)
    ):
        if outfit_id in outfits:
            outfits[outfit_id].garments.append(garment)
    spans: dict[dt.date, list[tuple[dt.datetime, dt.datetime]]] = {}
    for event in await get_events(since, until, None, user, session):
        start, end = _as_utc(event.start_at), _as_utc(event.end_at)
        day = start.astimezone(zone).date()
        while day <= last:
            opens = dt.datetime.combine(day, dt.time(), zone).astimezone(dt.UTC)
            closes = dt.datetime.combine(day + dt.timedelta(days=1), dt.time(), zone).astimezone(
                dt.UTC
            )
            if opens >= end and opens > start:
                break
            if day in days:
                worn = event.connections.wardrobe
                outfit = outfits.get(worn.outfit_id) if worn else None
                if outfit and outfit not in days[day].outfits:
                    days[day].outfits.append(outfit)
                # The event the wardrobe makes for an outfit is not something that happened.
                if not (outfit and event.all_day):
                    days[day].events.append(
                        DayEvent(**event.model_dump(include=set(DayEvent.model_fields)))
                    )
                if not event.all_day:
                    spans.setdefault(day, []).append((max(start, opens), min(end, closes)))
            day += dt.timedelta(days=1)
    for day, covered in spans.items():
        days[day].busy_hours = _covered_hours(covered)

    workouts = {
        row.id: row
        for row in await session.scalars(
            select(WorkoutSession).where(
                WorkoutSession.user_id == user.id,
                WorkoutSession.status == "completed",
                WorkoutSession.date >= since,
                WorkoutSession.date < until,
            )
        )
    }
    for workout in workouts.values():
        if found := days.get(_local_day(workout.date, zone)):
            found.workouts.append(workout.type)
    for session_id in await session.scalars(
        select(SetEntry.workout_session_id).where(SetEntry.workout_session_id.in_(workouts))
    ):
        if found := days.get(_local_day(workouts[session_id].date, zone)):
            found.training_sets += 1

    for meal in await session.scalars(
        select(MealLog).where(
            MealLog.user_id == user.id,
            MealLog.status == "logged",
            MealLog.date >= since,
            MealLog.date < until,
        )
    ):
        if not (found := days.get(_local_day(meal.date, zone))):
            continue
        found.meals_logged += 1
        if meal.calories is not None:
            found.calories = (found.calories or 0) + meal.calories
        if meal.protein_g is not None:
            found.protein_g = (found.protein_g or 0) + meal.protein_g
        found.water_units = (found.water_units or 0) + meal.water_units
        found.veg_fruit_units = (found.veg_fruit_units or 0) + meal.veg_units + meal.fruit_units
    for extra in await session.scalars(
        select(FoodDailyExtras).where(
            FoodDailyExtras.user_id == user.id,
            FoodDailyExtras.date >= first,
            FoodDailyExtras.date <= last,
        )
    ):
        found = days[extra.date]
        found.water_units = (found.water_units or 0) + extra.water_units
        found.veg_fruit_units = (found.veg_fruit_units or 0) + extra.veg_units + extra.fruit_units
    return days


# ── Weather ──────────────────────────────────────────────────────────

_weather_cache: dict[tuple[str, str], tuple[dt.datetime, dict[dt.date, Weather]]] = {}


async def recent_weather(prefs: UserSettings, place: str | None = None) -> dict[dt.date, Weather]:
    """Weather for the last three months at a place, or the user's city; empty when unavailable."""
    city = place or prefs.wardrobe_weather_city.strip()
    if not city:
        return {}
    key = (city, prefs.timezone)
    now = dt.datetime.now(dt.UTC)
    cached = _weather_cache.get(key)
    if cached and now - cached[0] < dt.timedelta(hours=1):
        return cached[1]
    result: dict[dt.date, Weather] = {}
    try:
        async with httpx.AsyncClient(timeout=6, follow_redirects=False) as client:
            found = await locate(client, city)
            if found is None:
                return {}
            response = await client.get(
                "https://api.open-meteo.com/v1/forecast",
                params={
                    "latitude": found["latitude"],
                    "longitude": found["longitude"],
                    "timezone": prefs.timezone,
                    "past_days": WEATHER_HISTORY_DAYS,
                    "forecast_days": 1,
                    "daily": (
                        "temperature_2m_min,temperature_2m_max,precipitation_sum,"
                        "daylight_duration,sunshine_duration,weather_code"
                    ),
                },
            )
            response.raise_for_status()
        daily = response.json()["daily"]
        for index, day in enumerate(daily["time"]):
            values = {name: daily[name][index] for name in daily if name != "time"}
            if None in values.values():
                continue
            result[dt.date.fromisoformat(day)] = Weather(
                place=", ".join(filter(None, (found["name"], found.get("country")))),
                min_c=values["temperature_2m_min"],
                max_c=values["temperature_2m_max"],
                rain_mm=values["precipitation_sum"],
                daylight_hours=round(values["daylight_duration"] / 3600, 1),
                sunshine_hours=round(values["sunshine_duration"] / 3600, 1),
                weather_code=values["weather_code"],
            )
    except (httpx.HTTPError, KeyError, ValueError, TypeError, IndexError):
        logger.warning("Weather history is unavailable")
        return {}
    _weather_cache[key] = (now, result)
    return result


async def _keep_weather(
    rows: list[DiaryEntry], prefs: UserSettings, today: dt.date, session: AsyncSession
) -> dict[dt.date, Weather]:
    """Store finished days' weather with the day, before it leaves the history window."""
    known = {row.date: Weather.model_validate(row.weather) for row in rows if row.weather}
    oldest = today - dt.timedelta(days=WEATHER_HISTORY_DAYS)
    missing = [row for row in rows if not row.weather and row.date >= oldest]
    for place in {row.place for row in missing}:
        recent = await recent_weather(prefs, place)
        for row in missing:
            if row.place == place and row.date in recent:
                known[row.date] = recent[row.date]
                if row.date < today:
                    row.weather = recent[row.date].model_dump()
    if missing:
        await session.commit()
    return known


async def _check_place(place: str | None) -> str | None:
    """Refuse a place the weather service does not know, while the user can still correct it."""
    if not (place := (place or "").strip()):
        return None
    try:
        async with httpx.AsyncClient(timeout=6, follow_redirects=False) as client:
            if await locate(client, place) is None:
                raise HTTPException(422, "Place not found. Try the town and country")
    except (httpx.HTTPError, ValueError):
        logger.warning("Place could not be checked")
    return place


# ── Routes ───────────────────────────────────────────────────────────


def _excerpt(text: str) -> str:
    return text if len(text) <= 140 else f"{text[:140].rstrip()}…"


def _document_text(page: Page) -> str:
    blocks = page.content.get("content")
    lines = (
        [" ".join(_plain_text(block).split()) for block in blocks]
        if isinstance(blocks, list)
        else []
    )
    return "\n".join(line for line in lines if line)


def _entry_response(entry: DiaryEntry, page: Page) -> EntryResponse:
    text = _document_text(page)
    return EntryResponse(
        id=page.id,
        date=entry.date,
        created_at=_as_utc(entry.created_at),
        mood=entry.mood,
        energy=entry.energy,
        focus=entry.focus,
        stress=entry.stress,
        sleep_hours=entry.sleep_hours,
        place=entry.place,
        excerpt=_excerpt(text),
        text=text,
        content=page.content,
    )


async def _zone(user: User, session: AsyncSession) -> ZoneInfo:
    return ZoneInfo((await _get_or_create_settings(user.id, session)).timezone)


@router.get("", response_model=list[EntrySummary])
async def list_entries(
    from_date: dt.date = Query(...),
    to_date: dt.date = Query(...),
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> list[EntryResponse]:
    """Entries by the day they are about, newest first."""
    # ponytail: reads every document for its excerpt; store the excerpt if years get slow.
    rows = await _entries(user, session, from_date, to_date)
    return [_entry_response(entry, page) for entry, page in rows]


@router.post("", response_model=EntryResponse, status_code=201)
async def create_entry(
    data: EntryCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> EntryResponse:
    """Make a new entry. A day can have any number of them, or none."""
    zone = await _zone(user, session)
    day = resolve_day(data.date.isoformat() if data.date else "today", zone)
    page = Page(
        user_id=user.id,
        title=f"{day:%A} {day.day} {day:%B %Y}",
        icon="📖",
        type="diary",
        content={"type": "doc", "content": []},
    )
    # Another entry about the day may already say where it was spent.
    known = next((e.place for e, _ in await _entries(user, session, day, day) if e.place), None)
    if data.place:
        await _check_place(data.place)
    session.add(page)
    await session.flush()
    session.add(DiaryEntry(page_id=page.id, user_id=user.id, date=day, place=known))
    await session.commit()
    patch = EntryPatch(**data.model_dump(exclude={"date"}, exclude_unset=True))
    return await patch_entry(UUID(page.id), patch, user, session)


@router.get("/patterns", response_model=PatternsResponse)
async def get_patterns(
    days: int = Query(default=365, ge=30, le=1095),
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> PatternsResponse:
    """How ratings relate to sleep, calendar, training, food, outfits and weather."""
    prefs = await _get_or_create_settings(user.id, session)
    zone = ZoneInfo(prefs.timezone)
    today = _now(zone).date()
    rows = [
        entry
        for entry, _ in await _entries(user, session, today - dt.timedelta(days=days), today)
        if any(getattr(entry, name) is not None for name in RATINGS)
    ]
    rated = {row.date for row in rows}
    if len(rated) < patterns.MIN_DAYS:
        return PatternsResponse(recorded_days=len(rated), tested=0, findings=[])
    # Several entries about one day count as one day, with their average.
    felt: dict[str, patterns.Series] = {}
    for name in FELT:
        by_day: dict[dt.date, list[float]] = {}
        for row in rows:
            if (rating := getattr(row, name)) is not None:
                by_day.setdefault(row.date, []).append(float(rating))
        felt[name] = {day: sum(found) / len(found) for day, found in by_day.items()}
    weather = await _keep_weather(rows, prefs, today, session)
    seen = await observe(user, min(rated) - dt.timedelta(days=2), max(rated), zone, session)
    factors: dict[str, patterns.Series] = {
        name: {
            day: float(value)
            for day, found in seen.items()
            if (value := getattr(found, name)) is not None
        }
        for name in (
            "busy_hours",
            "training_sets",
            "calories",
            "protein_g",
            "water_units",
            "veg_fruit_units",
        )
    }
    factors["sleep_hours"] = felt["sleep_hours"]
    factors["temperature_c"] = {day: (w.min_c + w.max_c) / 2 for day, w in weather.items()}
    for name in ("daylight_hours", "sunshine_hours", "rain_mm"):
        factors[name] = {day: getattr(w, name) for day, w in weather.items()}
    # Only rated days with a known outfit say anything about what was (not) worn.
    dressed = {
        day: (
            [outfit.name for outfit in found.outfits],
            [garment for outfit in found.outfits for garment in outfit.garments],
        )
        for day, found in seen.items()
        if found.outfits and day in rated
    }
    # Outfits first: a garment that only ever appears in one outfit is then left out.
    names = [
        *dict.fromkeys(name for worn, _ in dressed.values() for name in worn),
        *dict.fromkeys(name for _, garments in dressed.values() for name in garments),
    ]
    worn_on = {
        name: {day: float(any(name in group for group in on)) for day, on in dressed.items()}
        for name in names
    }
    tested, findings = patterns.find_patterns(felt, factors, worn_on)
    return PatternsResponse(
        recorded_days=len(rated),
        tested=tested,
        findings=[FindingResponse.model_validate(item) for item in findings],
    )


@router.get("/day/{day}", response_model=DayResponse)
async def get_day(
    day: str,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
    weather: Annotated[bool, Query(description="Also look up the weather if not stored")] = False,
) -> DayResponse:
    """One day (YYYY-MM-DD, or today): its entries and what the app recorded."""
    prefs = await _get_or_create_settings(user.id, session)
    zone = ZoneInfo(prefs.timezone)
    date = resolve_day(day, zone)
    rows = await _entries(user, session, date, date)
    stored = next((entry.weather for entry, _ in rows if entry.weather), None)
    found = Weather.model_validate(stored) if stored else None
    if weather and found is None:
        entries = [entry for entry, _ in rows]
        found = (
            await _keep_weather(entries, prefs, _now(zone).date(), session)
            if entries
            else await recent_weather(prefs)
        ).get(date)
    return DayResponse(
        date=date,
        entries=[DayEntry(**dict(_entry_response(entry, page))) for entry, page in rows],
        observations=(await observe(user, date, date, zone, session))[date],
        weather=found,
        place=next((entry.place for entry, _ in rows if entry.place), None),
        weather_city=prefs.wardrobe_weather_city.strip(),
    )


@router.put("/day/{day}/outfit", response_model=DayResponse)
async def set_outfit(
    day: str,
    data: OutfitChoice,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> DayResponse:
    """Say what was worn that day (null: nothing). Stored as the wardrobe's own plan."""
    prefs = await _get_or_create_settings(user.id, session)
    zone = ZoneInfo(prefs.timezone)
    date = resolve_day(day, zone)
    outfit = await wardrobe.owned_outfit(data.outfit_id, user, session) if data.outfit_id else None
    planned = False
    for plan in await wardrobe.schedule(user, session):
        if plan.start_at.astimezone(zone).date() != date:
            continue
        if outfit and plan.outfit_id == outfit.id:
            planned = True
            continue
        old = await wardrobe.owned_outfit(UUID(plan.outfit_id), user, session)
        if plan.title == f"Outfit: {old.name}":
            # The wardrobe made this event only to hold the outfit.
            await delete_event(plan.event_id, "all", None, user, session)
        else:
            await wardrobe.delete_schedule(UUID(plan.event_id), user, session)
    if outfit and not planned:
        calendars = list(
            await session.scalars(
                select(Calendar)
                .where(Calendar.user_id == user.id, Calendar.source == "local")
                .order_by(Calendar.created_at)
            )
        )
        if not calendars:
            raise HTTPException(400, "Create a calendar first; outfits are kept there")
        preferred = (prefs.wardrobe_default_calendar_id, prefs.default_calendar_id)
        calendar = next((row for row in calendars if row.id in preferred), calendars[0])
        await wardrobe.create_schedule(
            wardrobe.ScheduleInput(
                outfit_id=UUID(outfit.id),
                calendar_id=UUID(calendar.id),
                date=date,
                timezone=prefs.timezone,
            ),
            user,
            session,
        )
    return await get_day(date.isoformat(), user, session)


@router.get("/{entry_id}", response_model=EntryResponse)
async def get_entry(
    entry_id: UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> EntryResponse:
    return _entry_response(*await _entry(entry_id, user, session))


@router.patch("/{entry_id}", response_model=EntryResponse)
async def patch_entry(
    entry_id: UUID,
    data: EntryPatch,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> EntryResponse:
    """Set ratings or the place (null clears one) and/or add text to the end.
    Deleting is deleting the page."""
    entry, _ = await _entry(entry_id, user, session)
    for name in data.model_fields_set - {"text", "place"}:
        setattr(entry, name, getattr(data, name))
    if "place" in data.model_fields_set:
        place = await _check_place(data.place)
        for other, _ in await _entries(user, session, entry.date, entry.date):
            if other.place != place:
                other.place = place
                other.weather = None  # It was another town's.
    await session.commit()
    blocks: list[dict[str, object]] = [
        {"type": "paragraph", "content": [{"type": "text", "text": line.strip()}]}
        for line in (data.text or "").split("\n")
        if line.strip()
    ]
    if blocks:
        await append_page_content(str(entry_id), PageAppendContent(content=blocks), user, session)
    return await get_entry(entry_id, user, session)
