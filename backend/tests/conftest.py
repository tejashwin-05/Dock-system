import os
import tempfile

# Must be set before app imports create the engine.
_fd, _path = tempfile.mkstemp(suffix=".db")
os.close(_fd)
os.environ["DATABASE_URL"] = f"sqlite:///{_path}"

import pytest  # noqa: E402
from fastapi.testclient import TestClient  # noqa: E402

from app.main import app  # noqa: E402

NOW = "2026-12-12T09:00:00Z"
DAY = "2026-12-14"  # a Monday, safely after NOW


@pytest.fixture()
def client():
    with TestClient(app) as c:  # enters lifespan -> creates tables
        assert c.post("/api/v1/_test/reset").status_code == 204
        assert c.post("/api/v1/_test/clock", json={"now": NOW}).status_code == 204
        yield c
        c.post("/api/v1/_test/reset")


def book(client, carrier="AGRO_FRESH", start=f"{DAY}T06:00:00Z", slots=1, reference="R1"):
    return client.post("/api/v1/appointments", json={
        "carrier_id": carrier, "start": start, "slots": slots, "reference": reference,
    })


def set_clock(client, now):
    assert client.post("/api/v1/_test/clock", json={"now": now}).status_code == 204
