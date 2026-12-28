from datetime import UTC, datetime, timedelta
from uuid import uuid4

import pytest
from httpx import AsyncClient
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models import Calendar, CalendarEvent, DatabaseProperty, Link, Page, User
from app.security import hash_password

pytestmark = pytest.mark.anyio


async def _user_and_token(
    client: AsyncClient, session: AsyncSession, name: str
) -> tuple[User, str]:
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
        "/api/auth/login",
        json={"email": user.email, "password": "testpassword123"},
    )
    assert response.status_code == 200
    token = response.cookies.get("access_token")
    assert token
    return user, token


async def _event(session: AsyncSession, user: User, title: str = "Planning") -> CalendarEvent:
    calendar = Calendar(user_id=user.id, name="Personal", color="#123456")
    session.add(calendar)
    await session.flush()
    event = CalendarEvent(
        calendar_id=calendar.id,
        title=title,
        start_at=datetime.now(UTC),
        end_at=datetime.now(UTC) + timedelta(hours=1),
        connections={"notes": {"title": f"{title} notes"}},
    )
    session.add(event)
    await session.commit()
    return event


async def test_page_crud_and_ownership(client: AsyncClient, test_db_session: AsyncSession) -> None:
    _, owner_token = await _user_and_token(client, test_db_session, "notes-owner")
    _, other_token = await _user_and_token(client, test_db_session, "notes-other")

    created = await client.post(
        "/api/pages", json={"title": "Ideas", "icon": "💡"}, cookies={"access_token": owner_token}
    )
    assert created.status_code == 201
    page_id = created.json()["id"]

    patched = await client.patch(
        f"/api/pages/{page_id}",
        json={"title": "Good ideas", "position": "a9"},
        cookies={"access_token": owner_token},
    )
    assert patched.status_code == 200
    assert patched.json()["title"] == "Good ideas"
    assert (await client.get("/api/pages", cookies={"access_token": owner_token})).json()[0][
        "id"
    ] == page_id
    assert (
        await client.get(f"/api/pages/{page_id}", cookies={"access_token": other_token})
    ).status_code == 404
    assert (
        await client.patch(
            f"/api/pages/{page_id}",
            json={"title": "Stolen"},
            cookies={"access_token": other_token},
        )
    ).status_code == 404


async def test_append_content_adds_blocks_without_touching_existing_ones(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    """update_page's content field is a full replacement — there's no server-side merge —
    so /append exists specifically to add blocks safely without the caller reconstructing
    the whole document (and risking losing existing content by doing that wrong). See
    history 0237-0241 for the AI-agent-side motivation."""
    _, owner_token = await _user_and_token(client, test_db_session, "append-owner")
    _, other_token = await _user_and_token(client, test_db_session, "append-other")

    created = await client.post(
        "/api/pages",
        json={"title": "Groceries"},
        cookies={"access_token": owner_token},
    )
    page_id = created.json()["id"]
    await client.patch(
        f"/api/pages/{page_id}",
        json={
            "content": {
                "type": "doc",
                "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Milk"}]}],
            }
        },
        cookies={"access_token": owner_token},
    )

    appended_end = await client.post(
        f"/api/pages/{page_id}/append",
        json={
            "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Eggs"}]}],
            "position": "end",
        },
        cookies={"access_token": owner_token},
    )
    assert appended_end.status_code == 200
    blocks = appended_end.json()["content"]["content"]
    assert [b["content"][0]["text"] for b in blocks] == ["Milk", "Eggs"]

    appended_start = await client.post(
        f"/api/pages/{page_id}/append",
        json={
            "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Bread"}]}],
            "position": "start",
        },
        cookies={"access_token": owner_token},
    )
    assert appended_start.status_code == 200
    blocks = appended_start.json()["content"]["content"]
    assert [b["content"][0]["text"] for b in blocks] == ["Bread", "Milk", "Eggs"]

    denied = await client.post(
        f"/api/pages/{page_id}/append",
        json={"content": [{"type": "paragraph"}]},
        cookies={"access_token": other_token},
    )
    assert denied.status_code == 404

    empty = await client.post(
        f"/api/pages/{page_id}/append",
        json={"content": []},
        cookies={"access_token": owner_token},
    )
    assert empty.status_code == 422


async def test_append_content_on_a_brand_new_empty_page(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    """A freshly created page's content is {"type": "doc", "content": []} — append must
    treat that as zero existing blocks, not error on it."""
    _, owner_token = await _user_and_token(client, test_db_session, "append-fresh")
    created = await client.post(
        "/api/pages", json={"title": "New note"}, cookies={"access_token": owner_token}
    )
    page_id = created.json()["id"]

    appended = await client.post(
        f"/api/pages/{page_id}/append",
        json={"content": [{"type": "paragraph", "content": [{"type": "text", "text": "First"}]}]},
        cookies={"access_token": owner_token},
    )
    assert appended.status_code == 200
    assert appended.json()["content"]["content"][0]["content"][0]["text"] == "First"


async def test_soft_delete_and_restore_children(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    _, token = await _user_and_token(client, test_db_session, "notes-trash")
    parent = (
        await client.post("/api/pages", json={"title": "Parent"}, cookies={"access_token": token})
    ).json()
    child = (
        await client.post(
            "/api/pages",
            json={"title": "Child", "parent_page_id": parent["id"]},
            cookies={"access_token": token},
        )
    ).json()

    response = await client.delete(f"/api/pages/{parent['id']}", cookies={"access_token": token})
    assert response.status_code == 204
    assert (await client.get("/api/pages", cookies={"access_token": token})).json() == []
    assert {
        page["id"]
        for page in (await client.get("/api/pages/trash", cookies={"access_token": token})).json()
    } == {parent["id"], child["id"]}

    restored = await client.post(
        f"/api/pages/{parent['id']}/restore", cookies={"access_token": token}
    )
    assert restored.status_code == 200
    assert {
        page["id"]
        for page in (await client.get("/api/pages", cookies={"access_token": token})).json()
    } == {parent["id"], child["id"]}


async def test_event_note_bridge_is_atomic_and_idempotent(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    user, token = await _user_and_token(client, test_db_session, "notes-event")
    event = await _event(test_db_session, user)

    first = await client.post(f"/api/events/{event.id}/note", cookies={"access_token": token})
    second = await client.post(f"/api/events/{event.id}/note", cookies={"access_token": token})
    assert first.status_code == second.status_code == 201
    assert first.json()["id"] == second.json()["id"]
    assert first.json()["title"] == "Planning notes"

    pages = list(await test_db_session.scalars(select(Page).where(Page.user_id == user.id)))
    links = list(
        await test_db_session.scalars(
            select(Link).where(Link.source_type == "event", Link.source_id == event.id)
        )
    )
    assert len(pages) == len(links) == 1
    assert links[0].target_id == pages[0].id
    assert links[0].relation == "note"
    linked = await client.get(f"/api/events/{event.id}/links", cookies={"access_token": token})
    assert linked.json()[0]["title"] == pages[0].title
    assert linked.json()[0]["target_id"] == pages[0].id

    assert (
        await client.delete(f"/api/events/{event.id}", cookies={"access_token": token})
    ).status_code == 204
    assert await test_db_session.get(Page, pages[0].id) is not None
    assert list(await test_db_session.scalars(select(Link).where(Link.source_id == event.id))) == []


async def test_mentions_reconcile_and_backlinks(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    user, token = await _user_and_token(client, test_db_session, "notes-mentions")
    event = await _event(test_db_session, user, "Review")
    source = (
        await client.post("/api/pages", json={"title": "Source"}, cookies={"access_token": token})
    ).json()
    target = (
        await client.post("/api/pages", json={"title": "Target"}, cookies={"access_token": token})
    ).json()
    content = {
        "type": "doc",
        "content": [
            {"type": "mention", "attrs": {"type": "page", "id": target["id"]}},
            {"type": "eventMention", "attrs": {"id": event.id}},
        ],
    }
    response = await client.patch(
        f"/api/pages/{source['id']}",
        json={"content": content},
        cookies={"access_token": token},
    )
    assert response.status_code == 200
    links = list(
        await test_db_session.scalars(
            select(Link).where(Link.source_type == "page", Link.source_id == source["id"])
        )
    )
    assert {(link.target_type, link.target_id) for link in links} == {
        ("page", target["id"]),
        ("event", event.id),
    }
    backlinks = await client.get(
        f"/api/nodes/page/{target['id']}/backlinks", cookies={"access_token": token}
    )
    assert backlinks.json()[0]["source_id"] == source["id"]
    assert backlinks.json()[0]["title"] == "Source"

    cleared = await client.patch(
        f"/api/pages/{source['id']}",
        json={"content": {"type": "doc", "content": []}},
        cookies={"access_token": token},
    )
    assert cleared.status_code == 200
    assert (
        list(
            await test_db_session.scalars(
                select(Link).where(Link.source_type == "page", Link.source_id == source["id"])
            )
        )
        == []
    )


async def test_search_content_and_generic_links_are_owned(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    user, token = await _user_and_token(client, test_db_session, "notes-search")
    _, other_token = await _user_and_token(client, test_db_session, "notes-search-other")
    event = await _event(test_db_session, user, "Roadmap meeting")
    assert (
        await client.get(f"/api/events/{event.id}", cookies={"access_token": token})
    ).status_code == 200
    assert (
        await client.get(f"/api/events/{event.id}", cookies={"access_token": other_token})
    ).status_code == 404
    page = (
        await client.post("/api/pages", json={"title": "Weekly"}, cookies={"access_token": token})
    ).json()
    await client.patch(
        f"/api/pages/{page['id']}",
        json={
            "content": {
                "type": "doc",
                "content": [{"type": "paragraph", "content": [{"type": "text", "text": "Nebula"}]}],
            }
        },
        cookies={"access_token": token},
    )
    results = await client.get("/api/search?q=nebula", cookies={"access_token": token})
    assert [(item["type"], item["id"]) for item in results.json()] == [("page", page["id"])]
    assert (
        await client.get("/api/search?q=nebula", cookies={"access_token": other_token})
    ).json() == []

    created = await client.post(
        "/api/links",
        json={
            "source_type": "event",
            "source_id": event.id,
            "target_type": "page",
            "target_id": page["id"],
            "relation": "documents",
        },
        cookies={"access_token": token},
    )
    assert created.status_code == 201
    link_id = created.json()["id"]
    assert (
        await client.delete(f"/api/links/{link_id}", cookies={"access_token": other_token})
    ).status_code == 404
    assert (
        await client.delete(f"/api/links/{link_id}", cookies={"access_token": token})
    ).status_code == 204


async def test_patch_content_with_unknown_block_types_is_safe(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    """New TipTap node types (location, spreadsheet) must not break mention sync."""
    _, token = await _user_and_token(client, test_db_session, "notes-blocks")
    created = await client.post(
        "/api/pages", json={"title": "Trip"}, cookies={"access_token": token}
    )
    target = await client.post(
        "/api/pages", json={"title": "Packing list"}, cookies={"access_token": token}
    )
    content = {
        "type": "doc",
        "content": [
            {
                "type": "locationBlock",
                "attrs": {"address": "Plaza Mayor, Madrid", "lat": 40.4, "lng": -3.7},
            },
            {
                "type": "paragraph",
                "content": [
                    {
                        "type": "mention",
                        "attrs": {"id": target.json()["id"], "type": "page", "label": "Packing"},
                    }
                ],
            },
        ],
    }
    patched = await client.patch(
        f"/api/pages/{created.json()['id']}",
        json={"content": content},
        cookies={"access_token": token},
    )
    assert patched.status_code == 200
    backlinks = await client.get(
        f"/api/nodes/page/{target.json()['id']}/backlinks",
        cookies={"access_token": token},
    )
    assert [link["relation"] for link in backlinks.json()] == ["mentions"]


async def test_folder_pages_and_event_note_in_folder(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    user, token = await _user_and_token(client, test_db_session, "notes-folders")
    folder = await client.post(
        "/api/pages",
        json={"title": "Work", "type": "folder"},
        cookies={"access_token": token},
    )
    assert folder.status_code == 201
    assert folder.json()["type"] == "folder"
    folder_id = folder.json()["id"]

    event = await _event(test_db_session, user, "Sprint review")
    note = await client.post(
        f"/api/events/{event.id}/note",
        json={"title": "Review notes", "parent_page_id": folder_id},
        cookies={"access_token": token},
    )
    assert note.status_code == 201
    assert note.json()["parent_page_id"] == folder_id

    # force_new creates a second, distinct note for the same event.
    second = await client.post(
        f"/api/events/{event.id}/note",
        json={"title": "More notes", "force_new": True},
        cookies={"access_token": token},
    )
    assert second.status_code == 201
    assert second.json()["id"] != note.json()["id"]
    # Without force_new the idempotent shortcut still returns the first note.
    again = await client.post(
        f"/api/events/{event.id}/note", json={}, cookies={"access_token": token}
    )
    assert again.json()["id"] == note.json()["id"]


async def test_event_note_honors_draft_folder_id(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    user, token = await _user_and_token(client, test_db_session, "notes-draftfolder")
    folder = await client.post(
        "/api/pages",
        json={"title": "Trips", "type": "folder"},
        cookies={"access_token": token},
    )
    folder_id = folder.json()["id"]
    event = await _event(test_db_session, user, "Flight")
    event.connections = {"notes": {"title": "Itinerary", "folder_id": folder_id}}
    await test_db_session.commit()

    note = await client.post(
        f"/api/events/{event.id}/note", json={}, cookies={"access_token": token}
    )
    assert note.status_code == 201
    assert note.json()["parent_page_id"] == folder_id
    assert note.json()["title"] == "Itinerary"


async def test_permanent_delete_purges_subtree_and_links(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    _, token = await _user_and_token(client, test_db_session, "notes-purge")
    _, other = await _user_and_token(client, test_db_session, "notes-purge-other")
    parent = await client.post(
        "/api/pages", json={"title": "Parent"}, cookies={"access_token": token}
    )
    parent_id = parent.json()["id"]
    child = await client.post(
        "/api/pages",
        json={"title": "Child", "parent_page_id": parent_id},
        cookies={"access_token": token},
    )
    child_id = child.json()["id"]
    outsider = await client.post(
        "/api/pages", json={"title": "Outsider"}, cookies={"access_token": token}
    )
    await client.post(
        "/api/links",
        json={
            "source_type": "page",
            "source_id": outsider.json()["id"],
            "target_type": "page",
            "target_id": child_id,
            "relation": "mentions",
        },
        cookies={"access_token": token},
    )

    # Active pages cannot be permanently deleted.
    active = await client.delete(
        f"/api/pages/{parent_id}/permanent", cookies={"access_token": token}
    )
    assert active.status_code == 409

    assert (
        await client.delete(f"/api/pages/{parent_id}", cookies={"access_token": token})
    ).status_code == 204

    # Another user's trashed page is invisible.
    foreign = await client.delete(
        f"/api/pages/{parent_id}/permanent", cookies={"access_token": other}
    )
    assert foreign.status_code == 404

    gone = await client.delete(f"/api/pages/{parent_id}/permanent", cookies={"access_token": token})
    assert gone.status_code == 204
    assert (await test_db_session.scalar(select(Page).where(Page.id == parent_id))) is None
    assert (await test_db_session.scalar(select(Page).where(Page.id == child_id))) is None
    assert (await test_db_session.scalar(select(Link).where(Link.target_id == child_id))) is None


async def test_page_list_can_skip_documents(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    _, token = await _user_and_token(client, test_db_session, "summary-owner")
    cookies = {"access_token": token}
    page = (await client.post("/api/pages", json={"title": "Long"}, cookies=cookies)).json()
    doc = {"type": "doc", "content": [{"type": "paragraph"}]}
    await client.patch(f"/api/pages/{page['id']}", json={"content": doc}, cookies=cookies)

    [summary] = (await client.get("/api/pages?content=false", cookies=cookies)).json()
    # null, never {}: a client must not mistake "not loaded" for an empty note.
    assert summary["content"] is None
    assert summary["title"] == "Long"
    assert summary["effective_role"] == "owner"
    [full] = (await client.get("/api/pages", cookies=cookies)).json()
    assert full["content"] == doc


async def test_search_ranks_titles_first_and_returns_a_snippet(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    _, token = await _user_and_token(client, test_db_session, "search-ranking")
    cookies = {"access_token": token}
    titled = (await client.post("/api/pages", json={"title": "Lisbon"}, cookies=cookies)).json()
    body = (await client.post("/api/pages", json={"title": "Trips"}, cookies=cookies)).json()
    text = f"{'before ' * 20}lisbon in spring{' after' * 20}"
    await client.patch(
        f"/api/pages/{body['id']}",
        json={
            "content": {
                "type": "doc",
                "content": [{"type": "paragraph", "content": [{"type": "text", "text": text}]}],
            }
        },
        cookies=cookies,
    )

    results = (await client.get("/api/search?q=lisbon", cookies=cookies)).json()
    assert [result["id"] for result in results] == [titled["id"], body["id"]]
    assert results[0]["snippet"] is None
    assert "lisbon in spring" in results[1]["snippet"]
    assert results[1]["snippet"].startswith("…") and results[1]["snippet"].endswith("…")


async def test_database_pages_are_gone(client: AsyncClient, test_db_session: AsyncSession) -> None:
    _, token = await _user_and_token(client, test_db_session, "no-databases")
    response = await client.post(
        "/api/pages", json={"title": "X", "type": "database"}, cookies={"access_token": token}
    )
    assert response.status_code == 422


async def test_duplicate_copies_the_subtree_and_repoints_mentions(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    _, token = await _user_and_token(client, test_db_session, "duplicate")
    cookies = {"access_token": token}
    root = (await client.post("/api/pages", json={"title": "Weekly"}, cookies=cookies)).json()
    child = (
        await client.post(
            "/api/pages", json={"title": "Tasks", "parent_page_id": root["id"]}, cookies=cookies
        )
    ).json()
    mention = {"type": "mention", "attrs": {"id": child["id"], "label": "Tasks", "type": "page"}}
    await client.patch(
        f"/api/pages/{root['id']}",
        json={
            "is_template": True,
            "content": {"type": "doc", "content": [{"type": "paragraph", "content": [mention]}]},
        },
        cookies=cookies,
    )

    response = await client.post(f"/api/pages/{root['id']}/duplicate", cookies=cookies)
    assert response.status_code == 201
    clone = response.json()
    assert clone["id"] != root["id"]
    assert clone["is_template"] is False
    pages = (await client.get("/api/pages", cookies=cookies)).json()
    [clone_child] = [page for page in pages if page["parent_page_id"] == clone["id"]]
    assert clone_child["title"] == "Tasks"
    copied = clone["content"]["content"][0]["content"][0]["attrs"]["id"]
    assert copied == clone_child["id"]


async def test_trash_purges_pages_older_than_thirty_days(
    client: AsyncClient, test_db_session: AsyncSession
) -> None:
    user, token = await _user_and_token(client, test_db_session, "purge")
    page = Page(user_id=user.id, title="Old", deleted_at=datetime.now(UTC) - timedelta(days=31))
    test_db_session.add(page)
    await test_db_session.flush()
    page_id = page.id
    # Rows left over from a retired database page must not block the purge.
    test_db_session.add(DatabaseProperty(page_id=page_id, name="Done", type="checkbox"))
    await test_db_session.commit()

    trash = await client.get("/api/pages/trash", cookies={"access_token": token})
    assert trash.status_code == 200
    assert trash.json() == []
    assert await test_db_session.scalar(select(Page.id).where(Page.id == page_id)) is None
