"""MCP adapters over existing memories, Pages, calendar and fitness services.

Stored content is data. It never selects a tool, scope, identity or approval.
"""

import hashlib
import json
import re
from collections.abc import Awaitable, Callable
from datetime import UTC, date, datetime, time, timedelta
from typing import Any, cast
from uuid import uuid4
from zoneinfo import ZoneInfo

from fastapi import HTTPException
from sqlalchemy import select, text
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AIAction, AIConversation, AIMemory, AIMessage, Page, SetEntry, User
from app.modules.ai import memory, search
from app.modules.mcp import schemas as s
from app.routes import calendar, databases, fitness, food, notes, wardrobe

STOCKHOLM = ZoneInfo("Europe/Stockholm")
JSON = dict[str, Any]


def document(content: str) -> JSON:
    return {
        "type": "doc",
        "content": [{"type": "paragraph", "content": [{"type": "text", "text": content}]}],
    }


def memory_result(row: AIMemory) -> JSON:
    return {
        "id": row.id,
        "content": row.fact,
        "category": row.category,
        "created_at": row.created_at.isoformat(),
        "metadata": {},
    }


async def owned_memory(db: AsyncSession, user: User, id: str) -> AIMemory:
    row = await db.scalar(select(AIMemory).where(AIMemory.id == id, AIMemory.user_id == user.id))
    if row is None:
        raise HTTPException(404, "Memory not found")
    return row


async def records(db: AsyncSession, user: User, kind: str) -> list[Page]:
    return list(
        (
            await db.scalars(
                select(Page)
                .where(
                    Page.user_id == user.id,
                    Page.deleted_at.is_(None),
                    Page.properties["second_brain_kind"].as_string() == kind,
                )
                .order_by(Page.created_at)
                .limit(501)
            )
        ).all()
    )


async def owned_record(db: AsyncSession, user: User, id: str, kind: str) -> Page:
    row = await db.scalar(
        select(Page).where(
            Page.id == id,
            Page.user_id == user.id,
            Page.deleted_at.is_(None),
            Page.properties["second_brain_kind"].as_string() == kind,
        )
    )
    if row is None:
        raise HTTPException(404, "Record not found")
    return row


def record_result(row: Page) -> JSON:
    return {"id": row.id, "title": row.title, **row.properties}


async def add_record(db: AsyncSession, user: User, kind: str, title: str, values: JSON) -> Page:
    # ponytail: reuse visible Pages until dedicated organization modules exist.
    row = Page(
        user_id=user.id,
        title=title,
        content=document(json.dumps(values, ensure_ascii=False)),
        properties={"second_brain_kind": kind, "created_by": "ai_assistant", **values},
    )
    db.add(row)
    await db.flush()
    return row


def day_bounds(day: date) -> tuple[datetime, datetime]:
    # Wall-clock midnights preserve 23/25-hour days at DST transitions.
    return (
        datetime.combine(day, time.min, STOCKHOLM),
        datetime.combine(day + timedelta(days=1), time.min, STOCKHOLM),
    )


async def events(db: AsyncSession, user: User, span: s.DateRange) -> list[JSON]:
    start, _ = day_bounds(span.start)
    _, end = day_bounds(span.end)
    rows = await calendar.get_events(start, end, None, user, db)
    return [
        {
            "id": row.id,
            "title": row.title,
            "start_at": row.start_at.isoformat(),
            "end_at": row.end_at.isoformat(),
            "all_day": row.all_day,
            "calendar_id": row.calendar_id,
            "icon": row.icon,
            "color_override": row.color_override,
        }
        for row in rows
    ]


async def tasks(db: AsyncSession, user: User, span: s.DateRange) -> JSON:
    rows = await records(db, user, "task")
    matches = []
    for row in rows[:500]:
        due = row.properties.get("due_date")
        if not row.properties.get("completed") and isinstance(due, str):
            day = datetime.fromisoformat(due).astimezone(STOCKHOLM).date()
            if span.start <= day <= span.end:
                matches.append(record_result(row))
    return {
        "tasks": matches[:100],
        "truncated": len(rows) > 500 or len(matches) > 100,
        "unscheduled_tasks_omitted": True,
    }


async def daily(db: AsyncSession, user: User, span: s.DateRange) -> JSON:
    plans = [
        record_result(row)
        for row in await records(db, user, "daily_plan")
        if span.start.isoformat() <= str(row.properties.get("date")) <= span.end.isoformat()
    ]
    calendar_rows = await events(db, user, span)
    return {
        "timezone": "Europe/Stockholm",
        "calendar": calendar_rows[:200],
        "calendar_truncated": len(calendar_rows) > 200,
        **await tasks(db, user, span),
        "plans": plans[:100],
    }


HEALTH_NODES = {"meal_log", "workout_session"}


ACTIVITY = "ChatGPT activity"


def is_health(name: str, args: JSON) -> bool:
    """Whether a proposal touches health data (fitness scopes, hidden from read-only tokens)."""
    link = args.get("link")
    return (
        name in s.HEALTH
        or bool(args.get("workout_type") or args.get("meal_type"))
        or (
            isinstance(link, dict)
            and bool({link.get("source_type"), link.get("target_type")} & HEALTH_NODES)
        )
    )


async def proposals(db: AsyncSession, user: User, name: str, args: JSON) -> JSON:
    validated = (
        s.WRITE_INPUTS[name].model_validate(args).model_dump(mode="json", exclude_unset=True)
    )
    conversation = AIConversation(user_id=user.id, title=f"ChatGPT: {name}")
    db.add(conversation)
    await db.flush()
    call_id = str(uuid4())
    action = AIAction(
        user_id=user.id,
        conversation_id=conversation.id,
        tool=f"mcp_{name}",
        action=name.split("_")[0],
        origin="mcp",
        status="pending",
        preview={"call_id": call_id, "args": validated},
        risk_level="high_risk" if name in s.DESTRUCTIVE else "ordinary",
    )
    db.add(action)
    db.add(
        AIMessage(
            conversation_id=conversation.id,
            role="assistant",
            content=f"ChatGPT proposes {name}. Review the full arguments before approving.",
            status="awaiting_confirmation",
            tool_calls=[
                {
                    "id": call_id,
                    "type": "function",
                    "function": {"name": f"mcp_{name}", "arguments": json.dumps(validated)},
                }
            ],
        )
    )
    await db.commit()
    return {
        "ok": True,
        "status": "pending_confirmation",
        "action_id": action.id,
        "conversation_id": conversation.id,
        "preview": validated,
        "next_step": "Open this conversation in Second Brain Assistant and approve or reject. "
        "No domain data has changed. Use get_action_status after approval.",
    }


async def apply_confirmed(db: AsyncSession, user: User, name: str, args: JSON) -> JSON:
    """Apply a non-destructive write the user already confirmed in ChatGPT's own prompt."""
    result = await apply_write(name, args, db, user)
    data = result["data"]
    # One shared conversation keeps a readable log of what ChatGPT changed.
    conversation = await db.scalar(
        select(AIConversation)
        .where(AIConversation.user_id == user.id, AIConversation.title == ACTIVITY)
        .limit(1)
    )
    if conversation is None:
        conversation = AIConversation(user_id=user.id, title=ACTIVITY)
        db.add(conversation)
        await db.flush()
    action = AIAction(
        user_id=user.id,
        conversation_id=conversation.id,
        tool=f"mcp_{name}",
        action=name.split("_")[0],
        origin="mcp",
        status="executed",
        preview={"args": args},
        entity_id=data.get("id") if isinstance(data, dict) else None,
    )
    db.add(action)
    db.add(
        AIMessage(conversation_id=conversation.id, role="assistant", content=f"ChatGPT: {name}.")
    )
    await db.commit()
    return {"status": "applied", "action_id": action.id, "data": data}


async def validate_plan(db: AsyncSession, user: User, payload: s.DailyPlan) -> None:
    existing = await events(db, user, s.DateRange(start=payload.date, end=payload.date))
    for plan in await records(db, user, "daily_plan"):
        if plan.properties.get("date") == payload.date.isoformat():
            raise HTTPException(409, "A daily plan already exists for this date")
    activities = sorted(payload.activities, key=lambda item: item.start_at)
    _, day_end = day_bounds(payload.date)
    for index, item in enumerate(activities):
        if item.start_at.astimezone(STOCKHOLM).date() != payload.date or item.end_at > day_end:
            raise HTTPException(422, "Activities must fit within the Stockholm plan date")
        if index and activities[index - 1].end_at > item.start_at:
            raise HTTPException(409, "Activities overlap")
        if any(
            datetime.fromisoformat(event["start_at"]) < item.end_at
            and datetime.fromisoformat(event["end_at"]) > item.start_at
            for event in existing
        ):
            raise HTTPException(409, "Activity conflicts with an existing calendar occurrence")


async def apply_write(name: str, args: JSON, db: AsyncSession, user: User) -> JSON:
    """Execute only from the authenticated application approval flow."""
    payload = s.WRITE_INPUTS[name].model_validate(args)
    # Serialize MCP writes for one owner, including duplicate/overlap checks.
    if db.get_bind().dialect.name == "postgresql":
        key = int.from_bytes(hashlib.sha256(user.id.encode()).digest()[:8], signed=True)
        await db.execute(text("SELECT pg_advisory_xact_lock(:key)"), {"key": key})
    result: JSON
    if isinstance(payload, s.MemoryCreate):
        await memory.remember(db, user.id, payload.content, payload.category, commit=False)
        normalized = re.sub(r"\s+", " ", payload.content.strip().casefold())
        key_text = hashlib.sha256(f"{payload.category}:{normalized}".encode()).hexdigest()
        row = await db.scalar(
            select(AIMemory).where(AIMemory.user_id == user.id, AIMemory.normalized_key == key_text)
        )
        assert row is not None
        result = memory_result(row)
    elif isinstance(payload, s.MemoryUpdate):
        row = await owned_memory(db, user, str(payload.id))
        if payload.changes.content is not None:
            row.fact = payload.changes.content
        if payload.changes.category is not None:
            row.category = payload.changes.category
        normalized = re.sub(r"\s+", " ", row.fact.strip().casefold())
        normalized_key = hashlib.sha256(f"{row.category}:{normalized}".encode()).hexdigest()
        duplicate = await db.scalar(
            select(AIMemory.id).where(
                AIMemory.user_id == user.id,
                AIMemory.id != row.id,
                AIMemory.normalized_key == normalized_key,
            )
        )
        if duplicate:
            raise HTTPException(409, "Memory already exists")
        row.normalized_key = normalized_key
        result = memory_result(row)
    elif isinstance(payload, s.TaskCreate):
        values = payload.model_dump(mode="json")
        values["completed"] = False
        result = record_result(await add_record(db, user, "task", payload.title, values))
    elif isinstance(payload, s.TaskUpdate) or (
        isinstance(payload, s.Identifier) and name == "complete_task"
    ):
        page = await owned_record(db, user, str(payload.id), "task")
        changes = (
            payload.changes.model_dump(mode="json", exclude_unset=True)
            if isinstance(payload, s.TaskUpdate)
            else {"completed": True}
        )
        if changes.get("title") is not None:
            page.title = str(changes["title"])
        values = {**page.properties, **changes}
        page.properties, page.content = values, document(json.dumps(values))
        result = record_result(page)
    elif isinstance(payload, s.DailyPlan):
        await validate_plan(db, user, payload)
        result = record_result(
            await add_record(
                db, user, "daily_plan", f"Plan: {payload.date}", payload.model_dump(mode="json")
            )
        )
    elif isinstance(payload, s.GroceryCreate):
        normalized = " ".join(payload.name.casefold().split())
        matches = [
            row
            for row in await records(db, user, "grocery")
            if " ".join(row.title.casefold().split()) == normalized
        ]
        if matches:
            page = matches[0]
            previous = s.Quantity.model_validate(page.properties["quantity"])
            if previous.unit.casefold() != payload.quantity.unit.casefold():
                raise HTTPException(409, "Item exists with another unit; update it explicitly")
            quantity = s.Quantity(
                amount=previous.amount + payload.quantity.amount, unit=previous.unit
            )
            page.properties = {**page.properties, "quantity": quantity.model_dump()}
            page.content = document(json.dumps(page.properties))
            result = record_result(page)
        else:
            result = record_result(
                await add_record(db, user, "grocery", payload.name, payload.model_dump(mode="json"))
            )
    elif isinstance(payload, s.GroceryUpdate) or (
        isinstance(payload, s.Identifier) and name == "remove_grocery_item"
    ):
        page = await owned_record(db, user, str(payload.id), "grocery")
        if isinstance(payload, s.GroceryUpdate):
            changes = payload.changes.model_dump(mode="json", exclude_unset=True)
            if changes.get("name"):
                if any(
                    row.id != page.id and row.title.casefold() == str(changes["name"]).casefold()
                    for row in await records(db, user, "grocery")
                ):
                    raise HTTPException(409, "Grocery item already exists")
                page.title = str(changes["name"])
            page.properties = {**page.properties, **changes}
            page.content = document(json.dumps(page.properties))
        else:
            page.deleted_at = datetime.now(UTC)  # Uses the existing Notes trash/restore flow.
        result = record_result(page)
    elif isinstance(payload, s.WorkoutCreate):
        for entry in payload.exercises:
            await fitness._owned_exercise(str(entry.exercise_id), user, db)
        session = await fitness.build_workout_session(
            fitness.SessionCreate(date=payload.date, type=payload.type), user, db
        )
        for entry in payload.exercises:
            db.add(SetEntry(workout_session_id=session.id, **entry.model_dump(mode="json")))
        result = {
            "id": session.id,
            "date": payload.date.isoformat(),
            "sets": len(payload.exercises),
        }
    elif isinstance(payload, s.WorkoutUpdate):
        session = await fitness._owned_workout_session(str(payload.id), user, db)
        for field_name, value in payload.changes.model_dump(exclude_unset=True).items():
            setattr(session, field_name, value)
        result = {"id": session.id}
    elif isinstance(payload, s.NoteCreate):
        page = Page(user_id=user.id, title=payload.title, content=document(payload.content))
        db.add(page)
        await db.flush()
        result = {"id": page.id, "title": page.title}
    elif name in APP_WRITES:
        # Reuse the app's own route handlers so linked records, sharing and notifications
        # behave exactly like the UI. These handlers commit their own transaction.
        result = await APP_WRITES[name](payload, db, user)
    else:
        raise HTTPException(422, "Unsupported operation")
    await db.flush()
    return {"ok": True, "data": result, "summary": f"Applied {name}."}


def dumped(value: Any) -> JSON:
    return cast(JSON, value.model_dump(mode="json"))


async def write_event(p: Any, db: AsyncSession, user: User) -> JSON:
    if isinstance(p, s.EventCreate):
        values = p.model_dump(mode="json", exclude={"workout_type", "meal_type"})
        values["connections"] = {
            "fitness": {"workout_type": p.workout_type} if p.workout_type else None,
            "food": {"meal_type": p.meal_type} if p.meal_type else None,
        }
        data = calendar.EventWrite.model_validate(values)
        return dumped(await calendar.create_event(data, user, db))
    if isinstance(p, s.EventUpdate):
        patch = calendar.EventPatch.model_validate(
            {
                **p.changes.model_dump(mode="json", exclude_unset=True),
                "scope": p.scope,
                "occurrence_start": p.occurrence_start,
            }
        )
        return dumped(await calendar.patch_event(str(p.id), patch, user, db))
    await calendar.delete_event(str(p.id), p.scope, p.occurrence_start, user, db)
    return {"id": str(p.id)}


async def write_meal(p: Any, db: AsyncSession, user: User) -> JSON:
    if isinstance(p, s.MealCreate):
        return dumped(await food.create_meal_log(food.MealLogCreate(**p.model_dump()), user, db))
    if isinstance(p, s.MealUpdate):
        patch = food.MealLogPatch(**p.changes.model_dump(exclude_unset=True))
        return dumped(await food.update_meal_log(str(p.id), patch, user, db))
    if isinstance(p, s.FoodExtras):
        row = await food.upsert_daily_extras(food.ExtrasPatch(**p.model_dump()), user, db)
        return dumped(food.FoodDailyExtrasResponse.model_validate(row))
    await food.delete_meal_log(str(p.id), user, db)
    return {"id": str(p.id)}


async def write_garment(p: Any, db: AsyncSession, user: User) -> JSON:
    if isinstance(p, s.GarmentCreate):
        data = wardrobe.GarmentInput(**{**p.model_dump(), "notes": p.notes or ""})
        row = await wardrobe.create_garment(data, user, db)
    elif isinstance(p, s.GarmentUpdate):
        current = wardrobe.GarmentResponse.model_validate(
            await wardrobe.owned_garment(p.id, user, db)
        ).model_dump(exclude={"id"})
        data = wardrobe.GarmentInput(**{**current, **p.changes.model_dump(exclude_unset=True)})
        row = await wardrobe.update_garment(p.id, data, user, db)
    else:
        await wardrobe.delete_garment(p.id, user, db)
        return {"id": str(p.id)}
    return dumped(wardrobe.GarmentResponse.model_validate(row))


async def write_outfit(p: Any, db: AsyncSession, user: User) -> JSON:
    if isinstance(p, s.OutfitCreate):
        data = wardrobe.OutfitInput(**{**p.model_dump(), "notes": p.notes or ""})
        return dumped(await wardrobe.create_outfit(data, user, db))
    if isinstance(p, s.OutfitUpdate):
        current = next(
            (row for row in await wardrobe.outfits(user, db) if row.id == str(p.id)), None
        )
        if current is None:
            raise HTTPException(404, "Outfit not found")
        data = wardrobe.OutfitInput(
            **{**current.model_dump(exclude={"id"}), **p.changes.model_dump(exclude_unset=True)}
        )
        return dumped(await wardrobe.update_outfit(p.id, data, user, db))
    request = wardrobe.ScheduleInput(**p.model_dump())
    scheduled = dumped(await wardrobe.create_schedule(request, user, db))
    return {"id": scheduled["event_id"], **scheduled}


async def delete_outfit(p: Any, db: AsyncSession, user: User) -> JSON:
    await wardrobe.delete_outfit(p.id, user, db)
    return {"id": str(p.id)}


async def unschedule_outfit(p: Any, db: AsyncSession, user: User) -> JSON:
    await wardrobe.delete_schedule(p.id, user, db)
    return {"id": str(p.id)}


def blocks(content: str) -> list[JSON]:
    return [
        {"type": "paragraph", "content": [{"type": "text", "text": line}]}
        if line
        else {"type": "paragraph"}
        for line in content.split("\n")
    ]


def out(model: Any, value: Any) -> JSON:
    return dumped(model.model_validate(value, from_attributes=True))


async def removed(id: Any, call: Awaitable[Any]) -> JSON:
    await call
    return {"id": str(id)}


Write = Callable[[Any, AsyncSession, User], Awaitable[JSON]]


async def update_note(p: Any, db: AsyncSession, user: User) -> JSON:
    changes = p.changes.model_dump(mode="json", exclude_unset=True)
    return dumped(await notes.patch_page(str(p.id), notes.PagePatch(**changes), user, db))


async def replace_note_content(p: Any, db: AsyncSession, user: User) -> JSON:
    content = (
        {"type": "doc", "content": blocks(p.content)}
        if isinstance(p.content, str)
        else p.content.model_dump(exclude_none=True)
    )
    patch = notes.PagePatch(content=content)
    return dumped(await notes.patch_page(str(p.id), patch, user, db))


async def append_to_note(p: Any, db: AsyncSession, user: User) -> JSON:
    data = notes.PageAppendContent(content=blocks(p.content), position=p.position)
    return dumped(await notes.append_page_content(str(p.id), data, user, db))


async def update_set(p: Any, db: AsyncSession, user: User) -> JSON:
    row = await fitness.patch_set_entry(str(p.session_id), str(p.id), p.changes, user, db)
    return out(fitness.SetEntryResponse, row)


async def share_calendar(p: Any, db: AsyncSession, user: User) -> JSON:
    row = await calendar.create_calendar_share(str(p.calendar_id), p.share, user, db)
    return {"id": str(p.calendar_id), **dumped(row)}


async def update_calendar_share(p: Any, db: AsyncSession, user: User) -> JSON:
    data = calendar.SharePatch(role=p.role)
    row = await calendar.patch_calendar_share(
        str(p.calendar_id), str(p.recipient_id), data, user, db
    )
    return {"id": str(p.calendar_id), **dumped(row)}


# Each entry calls the same route handler the UI uses, with its own checks and commit.
APP_WRITES: dict[str, Write] = {
    "update_note": update_note,
    "replace_note_content": replace_note_content,
    "append_to_note": append_to_note,
    "trash_note": lambda p, db, u: removed(p.id, notes.delete_page(str(p.id), u, db)),
    "restore_note": lambda p, db, u: _dump(notes.restore_page(str(p.id), u, db)),
    "create_link": lambda p, db, u: _out(notes.LinkResponse, notes.create_link(p.link, u, db)),
    "delete_link": lambda p, db, u: removed(p.id, notes.delete_link(str(p.id), u, db)),
    "create_database_property": lambda p, db, u: _out(
        databases.PropertyResponse,
        databases.create_property(str(p.database_id), p.property, u, db),
    ),
    "update_database_property": lambda p, db, u: _out(
        databases.PropertyResponse, databases.patch_property(str(p.id), p.changes, u, db)
    ),
    "delete_database_property": lambda p, db, u: removed(
        p.id, databases.delete_property(str(p.id), u, db)
    ),
    "create_database_view": lambda p, db, u: _out(
        databases.ViewResponse, databases.create_view(str(p.database_id), p.view, u, db)
    ),
    "update_database_view": lambda p, db, u: _out(
        databases.ViewResponse, databases.patch_view(str(p.id), p.changes, u, db)
    ),
    "delete_database_view": lambda p, db, u: removed(p.id, databases.delete_view(str(p.id), u, db)),
    "create_exercise": lambda p, db, u: _out(
        fitness.ExerciseResponse, fitness.create_exercise(p.exercise, u, db)
    ),
    "update_exercise": lambda p, db, u: _out(
        fitness.ExerciseResponse, fitness.patch_exercise(str(p.id), p.changes, u, db)
    ),
    "delete_exercise": lambda p, db, u: removed(p.id, fitness.delete_exercise(str(p.id), u, db)),
    "create_fitness_goal": lambda p, db, u: _out(
        fitness.GoalResponse, fitness.create_goal(p.goal, u, db)
    ),
    "update_fitness_goal": lambda p, db, u: _out(
        fitness.GoalResponse, fitness.update_goal(str(p.id), p.changes, u, db)
    ),
    "delete_fitness_goal": lambda p, db, u: removed(p.id, fitness.delete_goal(str(p.id), u, db)),
    "log_body_metric": lambda p, db, u: _out(
        fitness.BodyMetricResponse, fitness.create_body_metric(p.metric, u, db)
    ),
    "update_body_metric": lambda p, db, u: _out(
        fitness.BodyMetricResponse, fitness.patch_body_metric(str(p.id), p.changes, u, db)
    ),
    "delete_body_metric": lambda p, db, u: removed(
        p.id, fitness.delete_body_metric(str(p.id), u, db)
    ),
    "add_workout_set": lambda p, db, u: _out(
        fitness.SetEntryResponse, fitness.create_set_entry(str(p.session_id), p.set, u, db)
    ),
    "update_workout_set": update_set,
    "delete_workout_set": lambda p, db, u: removed(
        p.id, fitness.delete_set_entry(str(p.session_id), str(p.id), u, db)
    ),
    "delete_workout_session": lambda p, db, u: removed(
        p.id, fitness.delete_session(str(p.id), u, db)
    ),
    "create_calendar": lambda p, db, u: _dump(calendar.create_calendar(p.calendar, u, db)),
    "update_calendar": lambda p, db, u: _dump(calendar.patch_calendar(str(p.id), p.changes, u, db)),
    "delete_calendar": lambda p, db, u: removed(p.id, calendar.delete_calendar(str(p.id), u, db)),
    "share_calendar": share_calendar,
    "update_calendar_share": update_calendar_share,
    "unshare_calendar": lambda p, db, u: removed(
        p.calendar_id,
        calendar.delete_calendar_share(str(p.calendar_id), str(p.recipient_id), u, db),
    ),
    "create_calendar_event": write_event,
    "update_calendar_event": write_event,
    "delete_calendar_event": write_event,
    "log_meal": write_meal,
    "update_meal_log": write_meal,
    "set_daily_food_extras": write_meal,
    "delete_meal_log": write_meal,
    "create_garment": write_garment,
    "update_garment": write_garment,
    "delete_garment": write_garment,
    "create_outfit": write_outfit,
    "update_outfit": write_outfit,
    "schedule_outfit": write_outfit,
    "delete_outfit": delete_outfit,
    "unschedule_outfit": unschedule_outfit,
}


async def _dump(call: Awaitable[Any]) -> JSON:
    return dumped(await call)


async def _out(model: Any, call: Awaitable[Any]) -> JSON:
    return out(model, await call)


async def execute_approved(name: str, args: JSON, db: AsyncSession, user_id: str) -> JSON:
    user = await db.get(User, user_id)
    if user is None or not user.is_active:
        raise HTTPException(401, "Inactive account")
    return await apply_write(name.removeprefix("mcp_"), args, db, user)


async def memory_search(
    db: AsyncSession, user: User, query: str, filters: s.MemoryFilters, limit: int
) -> list[JSON]:
    return await search.search(db, user.id, query, limit, {"memory"}, filters.category)
