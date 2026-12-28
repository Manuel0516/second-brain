import hashlib
import re
from typing import Any, cast

from sqlalchemy import CursorResult, delete, select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import AIMemory, AISkill

_CATEGORIES = ("fact", "profile", "preference", "correction")
_CATEGORY_LABELS = {
    "profile": "Profile",
    "preference": "Preferences",
    "correction": "Corrections",
    "fact": "Facts",
}
_CONSOLIDATION_SKILL = """# Memory consolidation

When asked to review or consolidate memory:
1. Call `profile()` (or `recall()`) to see current entries, grouped by category.
2. Look at the `fact` category for repeated patterns (the same kind of observation
   showing up across multiple entries) that add up to a durable preference or trait.
3. For each pattern found, call `remember(fact="<the consolidated insight>",
   category="preference")` (or `category="profile"` if it is about who the user is,
   not a preference).
4. Clear the raw facts that pattern replaced: `forget(category="fact")` if every fact
   entry fed into the consolidation, otherwise `forget(fact="<original fact text>")`
   one at a time for just the superseded ones. Do not leave superseded raw facts behind.
5. Never touch `profile`/`preference`/`correction` entries — only `fact` entries are
   raw enough to consolidate.
6. Tell the user briefly what you consolidated.
"""

_STARTER_SKILLS = {
    "memory-consolidation": _CONSOLIDATION_SKILL,
    "plan-my-day": """# Plan my day

When asked to plan the day, inspect today's calendar, incomplete tasks, recent food logs,
and current fitness goals. Identify conflicts and constraints, then propose a realistic
time-blocked plan. Ask before creating or moving events unless current autonomy permits it.
""",
    "diary-check-in": """# Evening diary check-in

A short, warm conversation that ends in a saved diary entry. Five minutes at most.
1. Call get_diary_day for the date first. Use what is recorded to ask about something real
   from the day; never ask for facts it already shows.
2. Ask one question at a time, two to four in total, then stop. Follow what the user brings
   up: what mattered, how it felt, what is on their mind for tomorrow. No advice unless asked.
3. If they are not already recorded, ask in one message for mood, energy, focus and stress
   from 1 to 5, and hours slept. The user may skip any of them. Never guess a rating.
4. Call save_diary_entry with text in the user's own words, first person and language, without
   embellishment, plus only the ratings they gave. Pass entry_id when the conversation is about
   an existing entry; otherwise pass the date, which makes a new one. Save once, at the end.
If the user is upset, listen first and skip the questions. You are not a therapist: if they
mention harming themselves, encourage contacting local emergency services or someone they trust.
""",
    "weekly-review": """# Weekly review

When asked for a weekly review, summarize completed and incomplete tasks, calendar load,
workouts, food patterns, and notable spending. Highlight wins, recurring friction, and no
more than three concrete priorities for next week. Never invent missing data.
""",
    "meal-planning": """# Meal planning

When asked for meal help, inspect recent food logs, nutrition goals, preferences, and the
calendar. Suggest practical meals that fit the user's targets and available time. State
assumptions, avoid medical claims, and only log food after the user confirms what was eaten.
""",
    "workout-coach": """# Workout coach

When asked about training, inspect fitness goals, recent sessions, and schedule constraints.
Recommend the next session using recent volume and recovery signals. Prefer gradual changes,
flag pain or injury concerns, and never record a workout that has not happened.
""",
    "spending-review": """# Spending review

When asked about finances, inspect the requested date range and group transactions into clear
patterns. Separate facts from estimates, call out unusual changes, and suggest a short list of
actionable adjustments. Never create or alter financial records without confirmation.
""",
    "capture-and-organize": """# Capture and organize

When the user gives unstructured thoughts, extract decisions, tasks, dates, and reference
material. Reuse existing pages when appropriate, suggest links to related entities, and show
the proposed structure before making broad or destructive changes.
""",
    "calendar-conventions": """# Calendar conventions

Resolve calendar ids and colors via list_calendars ONCE per conversation — check recent
facts (already in this prompt) first, since a prior conversation may have already cached
them. Never call list_calendars again just to re-check something already remembered.

Color rule: gym/workout events always go on the calendar colored blue; food/meal events
always go on the calendar colored green. Match by each calendar's actual `color` from
list_calendars, not by name alone (a calendar named "Fitness" is not necessarily blue).

The first time you resolve these in a conversation, cache them for every future
conversation, e.g.:
remember(fact="Gym calendar: <id> (<hex>, blue)", category="fact")
remember(fact="Food calendar: <id> (<hex>, green)", category="fact")
If no calendar clearly matches, ask once, then remember the answer — never guess a
calendar_id or assume a color.
""",
}


async def remember(
    session: AsyncSession, user_id: str, fact: str, category: str = "fact", *, commit: bool = True
) -> str:
    if category not in _CATEGORIES:
        category = "fact"
    normalized = re.sub(r"\s+", " ", fact.strip().casefold())
    key = hashlib.sha256(f"{category}:{normalized}".encode()).hexdigest()
    existing = await session.scalar(
        select(AIMemory.id).where(AIMemory.user_id == user_id, AIMemory.normalized_key == key)
    )
    if existing:
        return "Already remembered."
    session.add(AIMemory(user_id=user_id, fact=fact.strip(), category=category, normalized_key=key))
    if commit:
        await session.commit()
    else:
        await session.flush()
    return "Remembered." if category == "fact" else f"Remembered ({category})."


async def recall(session: AsyncSession, user_id: str) -> list[str]:
    return list(
        (await session.execute(select(AIMemory.fact).where(AIMemory.user_id == user_id))).scalars()
    )


async def forget(
    session: AsyncSession, user_id: str, fact: str | None = None, category: str | None = None
) -> str:
    query = delete(AIMemory).where(AIMemory.user_id == user_id)
    if fact:
        query = query.where(AIMemory.fact == fact)
    elif category:
        query = query.where(AIMemory.category == category)
    result = cast("CursorResult[Any]", await session.execute(query))
    await session.commit()
    count = result.rowcount or 0
    return f"Forgot {count} entr{'y' if count == 1 else 'ies'}."


async def profile(session: AsyncSession, user_id: str) -> str:
    rows = (
        (
            await session.execute(
                select(AIMemory).where(AIMemory.user_id == user_id).order_by(AIMemory.created_at)
            )
        )
        .scalars()
        .all()
    )
    by_category: dict[str, list[str]] = {category: [] for category in _CATEGORIES}
    for row in rows:
        by_category.setdefault(row.category, []).append(row.fact)
    sections = [
        f"{_CATEGORY_LABELS[category]}:\n" + "\n".join(f"- {item}" for item in items)
        for category in ("profile", "preference", "correction", "fact")
        if (items := by_category.get(category))
    ]
    return "\n\n".join(sections) if sections else "Nothing remembered yet."


async def ensure_starter_skills(session: AsyncSession, user_id: str) -> None:
    existing = set(
        (await session.execute(select(AISkill.name).where(AISkill.user_id == user_id))).scalars()
    )
    missing = [
        AISkill(user_id=user_id, name=name, content=content)
        for name, content in _STARTER_SKILLS.items()
        if name not in existing
    ]
    if missing:
        session.add_all(missing)
        await session.commit()


async def save_skill(session: AsyncSession, user_id: str, name: str, content: str) -> str:
    skill = (
        await session.execute(
            select(AISkill).where(AISkill.user_id == user_id, AISkill.name == name)
        )
    ).scalar_one_or_none()
    if skill:
        skill.content = content
    else:
        session.add(AISkill(user_id=user_id, name=name, content=content))
    await session.commit()
    return "Skill saved."


async def delete_skill(session: AsyncSession, user_id: str, name: str) -> str:
    await session.execute(delete(AISkill).where(AISkill.user_id == user_id, AISkill.name == name))
    await session.commit()
    return "Skill deleted."
