from tests.conftest import DAY, book, set_clock


# --- Category 1: validation ---
def test_valid_1_2_3_slot_bookings(client):
    r = book(client, start=f"{DAY}T06:00:00Z", slots=1)
    assert r.status_code == 201
    assert r.json()["data"]["door"] == 1 and r.json()["data"]["end"] == f"{DAY}T07:00:00Z"
    r = book(client, carrier="KISAN", start=f"{DAY}T10:00:00Z", slots=2)
    assert r.status_code == 201 and r.json()["data"]["end"] == f"{DAY}T12:00:00Z"
    r = book(client, carrier="METRO", start=f"{DAY}T14:00:00Z", slots=3)
    assert r.status_code == 201 and r.json()["data"]["end"] == f"{DAY}T17:00:00Z"
    # envelope shape
    body = r.json()
    assert body["statusCode"] == 201 and body["message"] == "SUCCESS"


def test_invalid_slots_rejected(client):
    for slots in (0, 4, -1, "two", 1.5, True):
        r = book(client, slots=slots)
        assert r.status_code == 422 and r.json()["message"] == "INVALID_SLOTS", slots


def test_unaligned_start_rejected(client):
    r = book(client, start=f"{DAY}T06:10:00Z")
    assert r.status_code == 422 and r.json()["message"] == "INVALID_START"
    r = book(client, start=f"{DAY}T06:00:30Z")
    assert r.status_code == 422 and r.json()["message"] == "INVALID_START"


def test_ending_after_22_rejected_but_22_exact_ok(client):
    r = book(client, start=f"{DAY}T21:00:00Z", slots=2)
    assert r.status_code == 422 and r.json()["message"] == "OUTSIDE_OPERATING_HOURS"
    r = book(client, start=f"{DAY}T20:00:00Z", slots=2)
    assert r.status_code == 201 and r.json()["data"]["end"] == f"{DAY}T22:00:00Z"


def test_before_opening_rejected(client):
    r = book(client, start=f"{DAY}T05:00:00Z")
    assert r.status_code == 422 and r.json()["message"] == "OUTSIDE_OPERATING_HOURS"


def test_past_and_exact_now_rejected(client):
    r = book(client, start="2026-12-12T08:00:00Z")
    assert r.status_code == 422 and r.json()["message"] == "START_IN_PAST"
    r = book(client, start="2026-12-12T09:00:00Z")  # exactly 'now'
    assert r.status_code == 422 and r.json()["message"] == "START_IN_PAST"


def test_bad_timestamp_and_missing_fields(client):
    r = book(client, start="not-a-date")
    assert r.status_code == 400 and r.json()["message"] == "INVALID_TIMESTAMP"
    r = client.post("/api/v1/appointments", json={"start": f"{DAY}T06:00:00Z", "slots": 1})
    assert r.status_code == 400 and r.json()["message"] == "INVALID_REQUEST"
    r = book(client, carrier="  ")
    assert r.status_code == 400


def test_reference_optional(client):
    r = client.post("/api/v1/appointments", json={
        "carrier_id": "X", "start": f"{DAY}T06:00:00Z", "slots": 1})
    assert r.status_code == 201 and r.json()["data"]["reference"] is None


# --- Category 2: door allocation ---
def test_lowest_free_door_then_no_door(client):
    a = book(client, carrier="A").json()["data"]
    b = book(client, carrier="B").json()["data"]
    assert (a["door"], b["door"]) == (1, 2)
    r = book(client, carrier="C")
    assert r.status_code == 409 and r.json()["message"] == "NO_DOOR_FREE"


def test_back_to_back_allowed(client):
    book(client, carrier="A", start=f"{DAY}T06:00:00Z", slots=2)  # 06-08 door1
    book(client, carrier="B", start=f"{DAY}T06:00:00Z", slots=1)  # 06-07 door2
    r = book(client, carrier="C", start=f"{DAY}T08:00:00Z", slots=1)
    assert r.status_code == 201 and r.json()["data"]["door"] == 1  # half-open: door1 free at 08


def test_partial_overlap_blocks_whole_window(client):
    book(client, carrier="A", start=f"{DAY}T07:00:00Z", slots=2)  # 07-09 door1
    book(client, carrier="B", start=f"{DAY}T07:00:00Z", slots=2)  # 07-09 door2
    r = book(client, carrier="C", start=f"{DAY}T08:00:00Z", slots=1)
    assert r.status_code == 409


def test_door1_preferred_when_free(client):
    book(client, carrier="A", start=f"{DAY}T06:00:00Z")  # door1 06-07
    book(client, carrier="B", start=f"{DAY}T06:00:00Z")  # door2 06-07
    r = book(client, carrier="C", start=f"{DAY}T07:00:00Z")
    assert r.json()["data"]["door"] == 1


# --- Category 3: carrier limits ---
def test_carrier_limit_six_slots(client):
    for hour in (6, 7, 8, 9, 10, 11):
        assert book(client, start=f"{DAY}T{hour:02d}:00:00Z").status_code == 201
    r = book(client, start=f"{DAY}T12:00:00Z")
    assert r.status_code == 409 and r.json()["message"] == "CARRIER_LIMIT_EXCEEDED"


def test_carrier_limit_counts_slots_not_appointments(client):
    assert book(client, start=f"{DAY}T06:00:00Z", slots=2).status_code == 201
    assert book(client, start=f"{DAY}T08:00:00Z", slots=3).status_code == 201  # 5 used
    r = book(client, start=f"{DAY}T11:00:00Z", slots=2)  # would be 7
    assert r.status_code == 409 and r.json()["message"] == "CARRIER_LIMIT_EXCEEDED"
    r = book(client, start=f"{DAY}T11:00:00Z", slots=1)  # exactly 6
    assert r.status_code == 201


def test_carrier_limit_is_per_utc_day(client):
    for hour in (6, 8, 10):
        assert book(client, start=f"{DAY}T{hour:02d}:00:00Z", slots=2).status_code == 201
    nxt = book(client, start="2026-12-15T06:00:00Z", slots=2)
    assert nxt.status_code == 201


def test_cancel_releases_quota(client):
    a = book(client, start=f"{DAY}T06:00:00Z", slots=3).json()["data"]
    book(client, start=f"{DAY}T09:00:00Z", slots=3)
    assert book(client, start=f"{DAY}T12:00:00Z").status_code == 409
    assert client.post(f"/api/v1/appointments/{a['appointment_id']}/cancel").status_code == 200
    assert book(client, start=f"{DAY}T12:00:00Z", slots=3).status_code == 201


def test_other_carrier_unaffected_by_limit(client):
    for hour in (6, 7, 8, 9, 10, 11):
        book(client, start=f"{DAY}T{hour:02d}:00:00Z")
    assert book(client, carrier="OTHER", start=f"{DAY}T12:00:00Z").status_code == 201


# --- Category 4: cancellation ---
def test_cancel_success_and_history(client):
    a = book(client).json()["data"]
    r = client.post(f"/api/v1/appointments/{a['appointment_id']}/cancel")
    assert r.status_code == 200 and r.json()["data"]["status"] == "CANCELLED"
    # still retrievable, and no longer blocks door/quota
    got = client.get(f"/api/v1/appointments/{a['appointment_id']}")
    assert got.status_code == 200 and got.json()["data"]["status"] == "CANCELLED"
    again = book(client, carrier="B", start=f"{DAY}T06:00:00Z")
    assert again.status_code == 201 and again.json()["data"]["door"] == 1


def test_cancel_exactly_two_hours_before_allowed(client):
    a = book(client, start=f"{DAY}T06:00:00Z").json()["data"]
    set_clock(client, f"{DAY}T04:00:00Z")
    r = client.post(f"/api/v1/appointments/{a['appointment_id']}/cancel")
    assert r.status_code == 200


def test_cancel_inside_cutoff_rejected(client):
    a = book(client, start=f"{DAY}T06:00:00Z").json()["data"]
    set_clock(client, f"{DAY}T04:00:01Z")
    r = client.post(f"/api/v1/appointments/{a['appointment_id']}/cancel")
    assert r.status_code == 409 and r.json()["message"] == "CANCEL_CUTOFF_PASSED"


def test_cancel_already_cancelled_and_missing(client):
    a = book(client).json()["data"]
    client.post(f"/api/v1/appointments/{a['appointment_id']}/cancel")
    r = client.post(f"/api/v1/appointments/{a['appointment_id']}/cancel")
    assert r.status_code == 409 and r.json()["message"] == "ALREADY_CANCELLED"
    r = client.post("/api/v1/appointments/nope/cancel")
    assert r.status_code == 404 and r.json()["message"] == "NOT_FOUND"
    assert client.get("/api/v1/appointments/nope").status_code == 404


# --- Listing / schedule ---
def test_list_filters_and_sorting(client):
    book(client, carrier="B", start=f"{DAY}T08:00:00Z")
    book(client, carrier="A", start=f"{DAY}T06:00:00Z")
    book(client, carrier="A", start=f"{DAY}T06:00:00Z")
    data = client.get("/api/v1/appointments", params={"date": DAY}).json()["data"]
    assert [d["carrier_id"] for d in data] == ["A", "A", "B"]
    assert len(client.get("/api/v1/appointments", params={"carrier_id": "A"}).json()["data"]) == 2
    assert client.get("/api/v1/appointments", params={"status": "CANCELLED"}).json()["data"] == []
    combined = client.get("/api/v1/appointments", params={
        "date": DAY, "carrier_id": "A", "status": "BOOKED"}).json()["data"]
    assert len(combined) == 2


def test_schedule_per_hour_interval_counting(client):
    book(client, carrier="A", start=f"{DAY}T06:00:00Z", slots=3)  # 06-09 door1
    book(client, carrier="B", start=f"{DAY}T07:00:00Z", slots=1)  # 07-08 door2
    data = client.get("/api/v1/schedule", params={"date": DAY}).json()["data"]
    assert len(data) == 16
    by_start = {d["start"]: d for d in data}
    assert by_start[f"{DAY}T06:00:00Z"]["booked"] == 1
    assert by_start[f"{DAY}T07:00:00Z"]["booked"] == 2
    assert by_start[f"{DAY}T08:00:00Z"]["booked"] == 1
    assert by_start[f"{DAY}T09:00:00Z"]["booked"] == 0
    for d in data:
        assert d["booked"] + d["free"] == 2


def test_schedule_invalid_date(client):
    assert client.get("/api/v1/schedule", params={"date": "bogus"}).status_code == 400
    assert client.get("/api/v1/schedule").status_code == 400


def test_healthz(client):
    r = client.get("/api/v1/healthz")
    assert r.status_code == 200 and r.json()["data"]["status"] == "ok"
