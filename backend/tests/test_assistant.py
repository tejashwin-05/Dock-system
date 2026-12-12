from tests.conftest import DAY, book


def test_plan_preview_execute_and_history(client):
    book(client, carrier="AgroFresh", start=f"{DAY}T06:00:00Z", slots=1)
    book(client, carrier="AgroFresh", start=f"{DAY}T12:00:00Z", slots=1)
    # 2026-12-14 is a Monday
    plan = client.post("/api/v1/assistant/plan", json={
        "prompt": "Move all AgroFresh bookings on Monday one hour later"})
    assert plan.status_code == 201
    data = plan.json()["data"]
    assert data["status"] == "PROPOSED"
    books = [a for a in data["actions"] if a["type"] == "BOOK"]
    assert len(books) == 2 and all(a["valid"] for a in books)
    assert books[0]["start"] == f"{DAY}T07:00:00Z"

    rejected = client.post("/api/v1/assistant/reject", json={"plan_id": data["plan_id"]})
    assert rejected.json()["data"]["status"] == "REJECTED"

    plan2 = client.post("/api/v1/assistant/plan", json={
        "prompt": "Move all AgroFresh bookings on Monday one hour later"}).json()["data"]
    res = client.post("/api/v1/assistant/execute", json={"plan_id": plan2["plan_id"]})
    assert res.status_code == 200
    assert res.json()["data"]["status"] == "EXECUTED"
    assert all(r["status"] == "OK" for r in res.json()["data"]["results"])

    starts = sorted(a["start"] for a in client.get(
        "/api/v1/appointments", params={"date": DAY, "status": "BOOKED"}).json()["data"])
    assert starts == [f"{DAY}T07:00:00Z", f"{DAY}T13:00:00Z"]

    history = client.get("/api/v1/assistant/plans").json()["data"]
    assert {p["status"] for p in history} == {"EXECUTED", "REJECTED"}

    # Regression: re-executing a finished plan must not duplicate bookings.
    again = client.post("/api/v1/assistant/execute", json={"plan_id": plan2["plan_id"]})
    assert again.status_code == 409 and again.json()["message"] == "ALREADY_EXECUTED"
    assert client.post("/api/v1/assistant/reject", json={"plan_id": plan2["plan_id"]}).status_code == 409
    booked = client.get("/api/v1/appointments", params={"date": DAY, "status": "BOOKED"}).json()["data"]
    assert len(booked) == 2


def test_plan_with_no_matching_bookings_returns_blocked_fallback(client):
    # Regression: fallback action passed a str to fmt() -> AttributeError.
    plan = client.post("/api/v1/assistant/plan", json={
        "prompt": "Move all NobodyCorp bookings on Monday one hour later"})
    assert plan.status_code == 201
    actions = plan.json()["data"]["actions"]
    assert len(actions) == 1
    assert actions[0]["valid"] is False
    assert "No matching bookings" in actions[0]["reason"]
    assert actions[0]["start"].endswith("T09:00:00Z")


def test_empty_prompt_rejected(client):
    r = client.post("/api/v1/assistant/plan", json={"prompt": "  "})
    assert r.status_code == 400
    assert client.post("/api/v1/assistant/execute", json={"plan_id": "nope"}).status_code == 404
