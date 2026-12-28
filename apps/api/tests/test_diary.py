import random
from datetime import UTC, date, datetime, timedelta
from typing import Any, cast
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import (
    AIAction,
    AIConversation,
    AIMessage,
    Calendar,
    CalendarEvent,
    DiaryEntry,
    Exercise,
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
from app.modules.ai import agent, tools
from app.modules.patterns import Series, correlation, find_patterns, ranks
from app.routes import diary
from app.security import hash_password

pytestmark = pytest.mark.anyio

DAY = date(2026, 3, 10)


async def _user(
    client: AsyncClient, session: AsyncSession, name: str
) -> tuple[User, dict[str, str]]:
    user = User(
        id=str(uuid4()),
        username=name,
        email=f"{name}@example.com",
        password_hash=hash_password("testpassword123"),
        is_active=True,
    )
    session.add(user)
    await session.commit()
    response = await client.post(
        "/api/auth/login", json={"email": user.email, "password": "testpassword123"}
    )
    token = response.cookies.get("access_token")
    assert token
    return user, {"access_token": token}


async def _make(client: AsyncClient, me: dict[str, str], **values: object) -> dict[str, Any]:
    response = await client.post("/api/diary", json={"date": str(DAY), **values}, cookies=me)
    assert response.status_code == 201, response.text
    return cast(dict[str, Any], response.json())


async def test_entries_exist_only_when_made_and_stay_private(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    _, me = await _user(client, test_db_session, "diary-me")
    _, other = await _user(client, test_db_session, "diary-other")
    span = {"from_date": "2026-03-01", "to_date": "2026-03-31"}

    # Looking at a day makes nothing.
    assert (await client.get(f"/api/diary/day/{DAY}", cookies=me)).json()["entries"] == []
    assert (await test_db_session.scalars(select(DiaryEntry))).all() == []

    first = await _make(client, me, mood=4, sleep_hours=7.5, text="First.\n\nSecond.")
    assert first["text"] == "First.\nSecond."
    second = await _make(client, me, text="Later the same day.")
    assert second["id"] != first["id"]
    # Adding text never replaces, and unmentioned ratings stay.
    url = f"/api/diary/{first['id']}"
    patched = await client.patch(url, json={"mood": None, "text": "Third."}, cookies=me)
    assert patched.json()["text"] == "First.\nSecond.\nThird."
    assert (patched.json()["mood"], patched.json()["sleep_hours"]) == (None, 7.5)

    listed = (await client.get("/api/diary", params=span, cookies=me)).json()
    assert [item["id"] for item in listed] == [second["id"], first["id"]]
    day = (await client.get(f"/api/diary/day/{DAY}", cookies=me)).json()
    assert len(day["entries"]) == 2

    assert (await client.get("/api/diary", params=span, cookies=other)).json() == []
    assert (await client.get(url, cookies=other)).status_code == 404
    assert (await client.patch(url, json={"mood": 1}, cookies=other)).status_code == 404
    # Found by search, but not one tree row per entry.
    assert (await client.get("/api/pages", cookies=me)).json() == []
    [hit] = (await client.get("/api/search?q=second", cookies=me)).json()
    assert hit["id"] == first["id"]


async def test_invalid_days_and_ratings_are_refused(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    _, me = await _user(client, test_db_session, "diary-invalid")
    tomorrow = datetime.now(UTC).date() + timedelta(days=2)
    for body in (
        {"date": str(tomorrow)},
        {"date": "yesterday"},
        {"mood": 6},
        {"sleep_hours": 25},
        {"happiness": 3},
    ):
        assert (await client.post("/api/diary", json=body, cookies=me)).status_code == 422
    assert (await test_db_session.scalars(select(DiaryEntry))).all() == []


async def test_today_lasts_until_four(monkeypatch: pytest.MonkeyPatch) -> None:
    from zoneinfo import ZoneInfo

    zone = ZoneInfo("Europe/Stockholm")
    for hour, expected in ((1, date(2026, 3, 9)), (5, DAY)):
        monkeypatch.setattr(
            diary, "_now", lambda _zone, hour=hour: datetime(2026, 3, 10, hour, tzinfo=zone)
        )
        assert diary.resolve_day("today", zone) == expected


async def test_day_observes_the_other_modules(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    user, me = await _user(client, test_db_session, "diary-observe")
    calendar = Calendar(user_id=user.id, name="Personal", color="#336699")
    exercise = Exercise(user_id=user.id, name="Squat", category="legs", unit="reps+weight")
    test_db_session.add_all([calendar, exercise])
    await test_db_session.flush()

    def event(title: str, start: datetime, hours: float, all_day: bool = False) -> CalendarEvent:
        return CalendarEvent(
            calendar_id=calendar.id,
            title=title,
            start_at=start,
            end_at=start + timedelta(hours=hours),
            all_day=all_day,
        )

    # Stockholm is UTC+1 in March, so the last event crosses its midnight.
    midnight = datetime(2026, 3, 9, 23, tzinfo=UTC)
    test_db_session.add_all(
        [
            event("Holiday", midnight, 24, all_day=True),
            event("Work", midnight + timedelta(hours=9), 3),
            event("Overlap", midnight + timedelta(hours=10), 3),
            event("Party", midnight + timedelta(hours=22), 4),
            event("Next day", midnight + timedelta(hours=30), 1),
        ]
    )
    workout = WorkoutSession(user_id=user.id, date=midnight + timedelta(hours=18), type="Legs")
    test_db_session.add(workout)
    await test_db_session.flush()
    test_db_session.add_all(
        [
            *(
                SetEntry(workout_session_id=workout.id, exercise_id=exercise.id, set_number=n)
                for n in (1, 2)
            ),
            MealLog(
                user_id=user.id,
                date=datetime(2026, 3, 10, tzinfo=UTC),
                meal_type="lunch",
                status="logged",
                calories=700,
                water_units=2,
            ),
            MealLog(
                user_id=user.id,
                date=datetime(2026, 3, 10, tzinfo=UTC),
                meal_type="dinner",
                status="planned",
                calories=900,
            ),
        ]
    )
    await test_db_session.commit()

    seen = (await client.get(f"/api/diary/day/{DAY}", cookies=me)).json()["observations"]
    assert [item["title"] for item in seen["events"]] == ["Holiday", "Work", "Overlap", "Party"]
    assert seen["busy_hours"] == 6  # 4 h of overlapping work, 2 h of party before midnight
    assert (seen["workouts"], seen["training_sets"]) == (["Legs"], 2)
    assert (seen["meals_logged"], seen["calories"], seen["water_units"]) == (1, 700, 2)
    assert seen["protein_g"] is None  # not recorded is not zero
    after = (await client.get("/api/diary/day/2026-03-11", cookies=me)).json()["observations"]
    assert [item["title"] for item in after["events"]] == ["Party", "Next day"]


async def test_weather_is_stored_once_the_day_is_over(
    client: AsyncClient, test_db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    user, me = await _user(client, test_db_session, "diary-weather")
    test_db_session.add(UserSettings(user_id=user.id, wardrobe_weather_city="Lund"))
    await test_db_session.commit()
    yesterday = datetime.now(UTC).date() - timedelta(days=1)
    weather = diary.Weather(
        min_c=1, max_c=5, rain_mm=0, daylight_hours=7, sunshine_hours=2, weather_code=3
    )

    async def available(_prefs: UserSettings, _place: str | None) -> dict[date, diary.Weather]:
        return {yesterday: weather}

    async def unavailable(_prefs: UserSettings, _place: str | None) -> dict[date, diary.Weather]:
        return {}

    url = f"/api/diary/day/{yesterday}"
    monkeypatch.setattr(diary, "recent_weather", available)
    await _make(client, me, date=str(yesterday), mood=3)
    assert (await client.get(f"{url}?weather=true", cookies=me)).json()["weather"]["max_c"] == 5
    monkeypatch.setattr(diary, "recent_weather", unavailable)
    assert (await client.get(url, cookies=me)).json()["weather"]["max_c"] == 5


async def test_the_place_of_a_day_decides_its_weather(
    client: AsyncClient, test_db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    user, me = await _user(client, test_db_session, "diary-place")
    test_db_session.add(UserSettings(user_id=user.id, wardrobe_weather_city="Lund"))
    await test_db_session.commit()
    yesterday = datetime.now(UTC).date() - timedelta(days=1)
    degrees = {None: 5, "Visby": 9}

    async def weather(_prefs: UserSettings, place: str | None) -> dict[date, diary.Weather]:
        found = diary.Weather(
            place=place or "Lund",
            min_c=1,
            max_c=degrees[place],
            rain_mm=0,
            daylight_hours=7,
            sunshine_hours=2,
            weather_code=3,
        )
        return {yesterday: found}

    async def locate(_client: object, name: str) -> dict[str, Any] | None:
        return {"name": name} if name == "Visby" else None

    monkeypatch.setattr(diary, "recent_weather", weather)
    monkeypatch.setattr(diary, "locate", locate)

    async def day() -> tuple[str | None, str, float]:
        body = (await client.get(f"/api/diary/day/{yesterday}?weather=true", cookies=me)).json()
        return body["place"], body["weather_city"], body["weather"]["max_c"]

    first = await _make(client, me, date=str(yesterday), mood=3)
    second = await _make(client, me, date=str(yesterday), text="Later")
    assert await day() == (None, "Lund", 5)

    # Saying it on one entry says it about the day, and replaces what was stored.
    url = f"/api/diary/{first['id']}"
    assert (await client.patch(url, json={"place": " Visby "}, cookies=me)).json()["mood"] == 3
    assert await day() == ("Visby", "Lund", 9)
    other = (await client.get(f"/api/diary/{second['id']}", cookies=me)).json()
    third = await _make(client, me, date=str(yesterday), text="Even later")
    assert other["place"] == third["place"] == "Visby"

    # A place nobody knows changes nothing, and makes no entry.
    assert (await client.patch(url, json={"place": "Xqz"}, cookies=me)).status_code == 422
    refused = await client.post("/api/diary", json={"place": "Xqz"}, cookies=me)
    assert refused.status_code == 422
    assert len((await test_db_session.scalars(select(DiaryEntry))).all()) == 3
    assert await day() == ("Visby", "Lund", 9)

    assert (await client.patch(url, json={"place": ""}, cookies=me)).json()["place"] is None
    assert await day() == (None, "Lund", 5)


async def test_trash_hides_an_entry_and_restore_brings_it_all_back(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    _, me = await _user(client, test_db_session, "diary-trash")
    entry = await _make(client, me, mood=2, text="Old")
    await client.delete(f"/api/pages/{entry['id']}", cookies=me)
    day = f"/api/diary/day/{DAY}"
    assert (await client.get(day, cookies=me)).json()["entries"] == []
    assert (await client.get(f"/api/diary/{entry['id']}", cookies=me)).status_code == 404
    await client.post(f"/api/pages/{entry['id']}/restore", cookies=me)
    [back] = (await client.get(day, cookies=me)).json()["entries"]
    assert (back["mood"], back["text"]) == (2, "Old")


async def test_choosing_the_outfit_of_the_day(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    user, me = await _user(client, test_db_session, "diary-outfit")
    other, _ = await _user(client, test_db_session, "diary-outfit-other")
    calendar = Calendar(user_id=user.id, name="Personal", color="#336699")
    suit = WardrobeOutfit(user_id=user.id, name="Suit")
    casual = WardrobeOutfit(user_id=user.id, name="Casual")
    theirs = WardrobeOutfit(user_id=other.id, name="Theirs")
    jacket = WardrobeGarment(user_id=user.id, name="Blue jacket", category="Jackets")
    test_db_session.add_all([calendar, suit, casual, theirs, jacket])
    await test_db_session.flush()
    test_db_session.add(WardrobeOutfitGarment(outfit_id=suit.id, garment_id=jacket.id))
    # The user's own event that happens to mention an outfit must survive every change.
    dinner = CalendarEvent(
        calendar_id=calendar.id,
        title="Dinner",
        start_at=datetime(2026, 3, 10, 18, tzinfo=UTC),
        end_at=datetime(2026, 3, 10, 20, tzinfo=UTC),
    )
    test_db_session.add(dinner)
    await test_db_session.commit()
    url = f"/api/diary/day/{DAY}/outfit"

    async def choose(outfit: WardrobeOutfit | None) -> dict[str, Any]:
        body = {"outfit_id": outfit.id if outfit else None}
        response = await client.put(url, json=body, cookies=me)
        assert response.status_code == 200, response.text
        return cast(dict[str, Any], response.json()["observations"])

    worn = await choose(suit)
    assert [(item["name"], item["garments"]) for item in worn["outfits"]] == [
        ("Suit", ["Blue jacket"])
    ]
    assert [item["title"] for item in worn["events"]] == ["Dinner"]
    # Choosing again replaces, it does not pile up; the wardrobe sees the same plan.
    await choose(casual)
    assert [item["name"] for item in (await choose(casual))["outfits"]] == ["Casual"]
    [plan] = (await client.get("/api/wardrobe/schedule", cookies=me)).json()
    assert plan["outfit_id"] == casual.id
    assert (await choose(None))["outfits"] == []
    titles = (await test_db_session.scalars(select(CalendarEvent.title))).all()
    assert titles == ["Dinner"]
    refused = await client.put(url, json={"outfit_id": theirs.id}, cookies=me)
    assert refused.status_code == 404


async def test_patterns_wait_for_enough_days_then_find_the_real_one(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    user, me = await _user(client, test_db_session, "diary-patterns")
    today = datetime.now(UTC).date()
    rng = random.Random(4)

    async def add(offsets: range) -> None:
        for offset in offsets:
            slept = rng.uniform(5, 9)
            page = Page(user_id=user.id, title="Day", type="diary", content={})
            test_db_session.add(page)
            await test_db_session.flush()
            test_db_session.add(
                DiaryEntry(
                    page_id=page.id,
                    user_id=user.id,
                    date=today - timedelta(days=offset + 1),
                    sleep_hours=slept,
                    energy=max(1, min(5, round(slept - 4 + rng.uniform(-0.6, 0.6)))),
                    mood=rng.randint(1, 5),
                )
            )

    await add(range(20))
    await test_db_session.commit()
    early = (await client.get("/api/diary/patterns", cookies=me)).json()
    assert (early["recorded_days"], early["findings"]) == (20, [])

    await add(range(20, 60))
    await test_db_session.commit()
    found = (await client.get("/api/diary/patterns", cookies=me)).json()
    assert found["recorded_days"] == 60
    top = found["findings"][0]
    assert (top["outcome"], top["factor"], top["lag_days"]) == ("energy", "sleep_hours", 0)
    assert top["text"] == "Energy tends to be higher on days when you slept more."
    assert top["high_average"] > top["low_average"]


async def test_an_outfit_can_be_a_pattern() -> None:
    days = [DAY + timedelta(days=offset) for offset in range(60)]
    rng = random.Random(1)
    suit = {day: float(rng.random() < 0.3) for day in days}
    mood = {day: 3 + 1.2 * suit[day] + rng.gauss(0, 0.6) for day in days}
    rare = {day: float(index == 0) for index, day in enumerate(days)}
    # The jacket only ever comes with the suit, and one day in the coat proves nothing.
    tested, [found] = find_patterns(
        {"mood": mood}, {}, {"Suit": suit, "Blue jacket": dict(suit), "Coat": rare}
    )
    assert tested == 1
    assert found.text == "Mood tends to be higher on days when you wore Suit."
    assert found.high_days == sum(suit.values())


async def test_rank_statistics() -> None:
    assert ranks([10, 30, 20, 20]) == [1, 4, 2.5, 2.5]
    assert correlation([1, 2, 3], [2, 4, 6]) == pytest.approx(1)
    assert correlation([1, 1, 1], [1, 2, 3]) == 0


async def test_noise_rarely_becomes_a_pattern() -> None:
    """Independent series, including slowly drifting ones, must not look related."""
    days = [DAY + timedelta(days=offset) for offset in range(120)]
    false_alarms = 0
    for seed in range(40):
        rng = random.Random(seed)

        def drifting(rng: random.Random = rng) -> Series:
            level, series = 0.0, {}
            for day in days:
                level = 0.8 * level + rng.gauss(0, 1)
                series[day] = level
            return series

        felt = {name: drifting() for name in ("mood", "energy", "focus", "stress")}
        causes = {name: drifting() for name in ("sleep_hours", "busy_hours", "training_sets")}
        false_alarms += bool(find_patterns(felt, causes)[1])
    assert false_alarms <= 8


async def test_assistant_adds_to_an_entry_or_makes_one_and_undoes_both(
    client: AsyncClient, test_db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    user, me = await _user(client, test_db_session, "diary-ai")
    monkeypatch.setattr(tools, "request_factory", lambda: client)
    mine = await _make(client, me, mood=3, text="Mine.")
    db = test_db_session

    async def save(args: dict[str, object]) -> dict[str, object]:
        before = await tools.preimage("save_diary_entry", args, db, user.id)
        result = await tools.execute("save_diary_entry", args, db, user.id)
        assert result["ok"], result
        return {"before": before, "result": result["data"]}

    added = await save({"entry_id": mine["id"], "text": "From our chat.", "mood": 5, "stress": 2})
    made = await save({"date": str(DAY), "text": "A second one."})
    read = await tools.execute("get_diary_day", {"date": str(DAY)}, db, user.id)
    assert "From our chat." in read["model_content"] and "A second one." in read["model_content"]
    for payload in (made, added):
        ok, _, summary = await tools.undo("save_diary_entry", payload, user.id, db)
        assert ok, summary
    [left] = (await client.get(f"/api/diary/day/{DAY}", cookies=me)).json()["entries"]
    assert (left["text"], left["mood"], left["stress"]) == ("Mine.", 3, None)


async def test_a_closed_browser_never_fails_a_save(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    from app.collaboration import note_connections

    class Gone:
        async def send_json(self, _message: object) -> None:
            raise RuntimeError("Unexpected ASGI message 'websocket.send'")

    user, me = await _user(client, test_db_session, "diary-gone")
    page_id = (await _make(client, me))["id"]
    url = f"/api/diary/{page_id}"
    note_connections.connections[page_id][Gone()] = user.id  # type: ignore[index]
    saved = await client.patch(url, json={"text": "Still saved."}, cookies=me)
    assert (saved.status_code, saved.json()["text"]) == (200, "Still saved.")
    assert page_id not in note_connections.connections


async def test_approving_a_check_in_saves_the_day(
    client: AsyncClient, test_db_session: AsyncSession, monkeypatch: pytest.MonkeyPatch
) -> None:
    user, me = await _user(client, test_db_session, "diary-approve")
    monkeypatch.setattr(tools, "request_factory", lambda: client)
    monkeypatch.setattr(agent, "run_detached", lambda *_args, **_kwargs: iter(["data: {}\n\n"]))
    chat = AIConversation(user_id=user.id, title="Check-in")
    test_db_session.add(chat)
    await test_db_session.flush()
    args = {"date": str(DAY), "text": "A long but good day.", "energy": 3}
    action = AIAction(
        user_id=user.id,
        conversation_id=chat.id,
        tool="save_diary_entry",
        action="save",
        preview={"call_id": "one", "args": args},
        status="pending",
        risk_level="low",
        confirmations_required=1,
    )
    message = AIMessage(
        conversation_id=chat.id,
        role="assistant",
        tool_calls=[
            {
                "id": "one",
                "type": "function",
                "function": {"name": "save_diary_entry", "arguments": "{}"},
            }
        ],
        status="awaiting_confirmation",
    )
    test_db_session.add_all([action, message])
    await test_db_session.commit()
    confirmed = await client.post(
        f"/api/ai/conversations/{chat.id}/confirm", json={"action_id": action.id}, cookies=me
    )
    assert confirmed.status_code == 200, confirmed.text
    [day] = (await client.get(f"/api/diary/day/{DAY}", cookies=me)).json()["entries"]
    assert (day["text"], day["energy"], day["mood"]) == ("A long but good day.", 3, None)
