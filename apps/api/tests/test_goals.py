from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Exercise, Goal, User
from app.security import hash_password

pytestmark = pytest.mark.anyio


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


async def _fitness_goal(session: AsyncSession, user: User, **values: object) -> str:
    goal = Goal(user_id=user.id, **values)
    session.add(goal)
    await session.commit()
    return goal.id


async def test_goals_are_general_private_and_can_be_achieved(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    _, me = await _user(client, test_db_session, "goals-me")
    _, other = await _user(client, test_db_session, "goals-other")
    made = await client.post(
        "/api/goals", json={"title": " Learn Swedish ", "category": "Languages"}, cookies=me
    )
    assert made.status_code == 201, made.text
    goal = made.json()
    assert (goal["title"], goal["note"], goal["achieved_on"]) == ("Learn Swedish", "", None)

    url = f"/api/goals/{goal['id']}"
    done = await client.patch(url, json={"achieved_on": "2026-12-28"}, cookies=me)
    assert done.json() == {**goal, "achieved_on": "2026-12-28"}
    again = await client.patch(url, json={"achieved_on": None, "note": "B2"}, cookies=me)
    assert again.json() == {**goal, "note": "B2"}

    for body in ({"title": "  "}, {"title": None}, {"category": ""}, {"progress": 3}):
        assert (await client.patch(url, json=body, cookies=me)).status_code == 422, body
    assert (await client.get("/api/goals", cookies=other)).json()["goals"] == []
    assert (await client.patch(url, json={"note": "x"}, cookies=other)).status_code == 404
    assert (await client.delete(url, cookies=other)).status_code == 404
    assert (await client.delete(url, cookies=me)).status_code == 204
    assert (await client.get("/api/goals", cookies=me)).json()["goals"] == []


async def test_a_goal_follows_its_fitness_goal(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    user, me = await _user(client, test_db_session, "goals-fit")
    stranger, _ = await _user(client, test_db_session, "goals-fit-other")
    exercise = Exercise(user_id=user.id, name="Pull-up", category="pull", unit="reps")
    test_db_session.add(exercise)
    await test_db_session.flush()
    weight = await _fitness_goal(
        test_db_session, user, target_type="body_metric", metric_key="weight", target_value=60
    )
    await _fitness_goal(
        test_db_session,
        user,
        target_type="exercise_reps",
        exercise_id=exercise.id,
        target_value=15,
        order_index=1,
    )
    foreign = await _fitness_goal(
        test_db_session, stranger, target_type="body_metric", metric_key="weight", target_value=80
    )
    logged = await client.post(
        "/api/fitness/body-metrics",
        json={"date": "2026-12-20T08:00:00Z", "weight": 64.5},
        cookies=me,
    )
    assert logged.status_code in (200, 201), logged.text

    body = {"title": "Reach 60 kg", "category": "Fitness"}
    refused = await client.post("/api/goals", json={**body, "fitness_goal_id": foreign}, cookies=me)
    assert refused.status_code == 404
    made = await client.post("/api/goals", json={**body, "fitness_goal_id": weight}, cookies=me)
    assert made.json()["fitness_goal_id"] == weight

    listed = (await client.get("/api/goals", cookies=me)).json()["fitness_goals"]
    assert [(g["label"], g["unit"], g["current"], g["target"]) for g in listed] == [
        ("Weight", "kg", 64.5, 60),
        ("Pull-up", "reps", None, 15),
    ]
    assert [g["is_body_metric"] for g in listed] == [True, False]
