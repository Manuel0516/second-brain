"""Life goals: what the user wants to accomplish, big or small, in their own categories.

A goal that is measurable in Fitness points at that fitness goal, which stays the
only place where its target and progress live.
"""

import datetime as dt
from typing import Annotated, Literal
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, status
from pydantic import BaseModel, ConfigDict, StringConstraints
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.database import get_async_session
from app.dependencies import get_current_user
from app.models import Exercise, LifeGoal, User
from app.routes import fitness

router = APIRouter(prefix="/api/goals", tags=["goals"])

Title = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]
Category = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=60)]
Note = Annotated[str, StringConstraints(max_length=5_000)]


class GoalCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Title
    category: Category
    note: Note = ""
    target_date: dt.date | None = None
    fitness_goal_id: UUID | None = None


class GoalPatch(BaseModel):
    model_config = ConfigDict(extra="forbid")

    title: Title | None = None
    category: Category | None = None
    note: Note | None = None
    target_date: dt.date | None = None
    fitness_goal_id: UUID | None = None
    achieved_on: dt.date | None = None


class GoalResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: str
    title: str
    category: str
    note: str
    target_date: dt.date | None
    fitness_goal_id: str | None
    achieved_on: dt.date | None


class FitnessProgress(BaseModel):
    id: str
    label: str
    unit: Literal["kg", "reps"]
    # Body weight may have to go down, so it has no "percent done".
    is_body_metric: bool
    current: float | None
    target: float


class GoalsResponse(BaseModel):
    goals: list[GoalResponse]
    fitness_goals: list[FitnessProgress]


async def _owned(goal_id: UUID, user: User, session: AsyncSession) -> LifeGoal:
    goal = await session.scalar(
        select(LifeGoal).where(LifeGoal.id == str(goal_id), LifeGoal.user_id == user.id)
    )
    if goal is None:
        raise HTTPException(status_code=404, detail="Goal not found")
    return goal


async def _fitness_progress(user: User, session: AsyncSession) -> list[FitnessProgress]:
    goals = await fitness.list_goals(user, session)
    names = {
        row.id: row.name
        for row in await session.execute(
            select(Exercise.id, Exercise.name).where(
                Exercise.id.in_([goal.exercise_id for goal in goals if goal.exercise_id])
            )
        )
    }
    return [
        FitnessProgress(
            id=goal.id,
            label=names.get(goal.exercise_id or "")
            or (goal.metric_key or "exercise").replace("_", " ").capitalize(),
            unit="reps" if goal.target_type == "exercise_reps" else "kg",
            is_body_metric=goal.target_type == "body_metric",
            current=goal.current_value,
            target=goal.target_value,
        )
        for goal in goals
    ]


@router.get("", response_model=GoalsResponse)
async def list_goals(
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> GoalsResponse:
    goals = await session.scalars(
        select(LifeGoal).where(LifeGoal.user_id == user.id).order_by(LifeGoal.created_at)
    )
    return GoalsResponse(
        goals=[GoalResponse.model_validate(goal) for goal in goals],
        fitness_goals=await _fitness_progress(user, session),
    )


@router.post("", response_model=GoalResponse, status_code=status.HTTP_201_CREATED)
async def create_goal(
    data: GoalCreate,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> LifeGoal:
    values = data.model_dump()
    if data.fitness_goal_id:
        linked = await fitness._owned_goal(str(data.fitness_goal_id), user, session)
        values["fitness_goal_id"] = linked.id
    goal = LifeGoal(user_id=user.id, **values)
    session.add(goal)
    await session.commit()
    await session.refresh(goal)
    return goal


@router.patch("/{goal_id}", response_model=GoalResponse)
async def update_goal(
    goal_id: UUID,
    data: GoalPatch,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> LifeGoal:
    goal = await _owned(goal_id, user, session)
    for key, value in data.model_dump(exclude_unset=True).items():
        if key in ("title", "category", "note") and value is None:
            raise HTTPException(status_code=422, detail=f"{key} cannot be empty")
        if key == "fitness_goal_id" and value:
            value = (await fitness._owned_goal(str(value), user, session)).id
        setattr(goal, key, value)
    await session.commit()
    await session.refresh(goal)
    return goal


@router.delete("/{goal_id}", status_code=status.HTTP_204_NO_CONTENT)
async def delete_goal(
    goal_id: UUID,
    user: User = Depends(get_current_user),
    session: AsyncSession = Depends(get_async_session),
) -> None:
    await session.delete(await _owned(goal_id, user, session))
    await session.commit()
