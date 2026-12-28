
import json
import sys
import threading
import subprocess
import urllib.request
import urllib.error

from datetime import date, timedelta
from pathlib import Path
from unittest.mock import patch

sys.path.insert(
    0,
    str(Path(__file__).resolve().parent.parent / "api"),
)

import analytics_api as api


# Start an isolated test server on an available port
server = api.ThreadingHTTPServer(
    ("127.0.0.1", 0),
    api.Handler,
)

api.Handler.log_message = lambda *args: None

port = server.server_address[1]
base_url = f"http://127.0.0.1:{port}"

thread = threading.Thread(
    target=server.serve_forever,
    daemon=True,
)

thread.start()

results = []


def post(body, endpoint="/api/recommendations"):
    data = (
        body
        if isinstance(body, bytes)
        else json.dumps(body).encode("utf-8")
    )

    request = urllib.request.Request(
        base_url + endpoint,
        data=data,
        headers={"Content-Type": "application/json"},
        method="POST",
    )

    try:
        with urllib.request.urlopen(
            request,
            timeout=15,
        ) as response:
            return response.status, json.load(response)

    except urllib.error.HTTPError as exc:
        return exc.code, json.load(exc)


def meat(hours, temp=4, status="fresh", batch_id=1):
    return {
        "batch_id": batch_id,
        "item_name": "Chicken",
        "category": "Meat",
        "weight_kg": 1,
        "hours_to_expiry": hours,
        "ambient_temp_c": temp,
        "status": status,
    }


def check(case, passed, got):
    passed = bool(passed)
    results.append((case, passed))

    print(
        case,
        "PASS" if passed else "FAIL",
        got,
    )


def expect_http(case, body, expected, endpoint="/api/recommendations"):
    code, out = post(body, endpoint)

    check(
        case,
        code == expected,
        f"HTTP {code} (expected {expected})",
    )


try:

    # Existing scoring tests: M4-M6

    for case, batch, action in [
        ("M4", meat(100), "DONATE"),
        ("M5", meat(100, 30), "DISCARD"),
        ("M6", meat(-5), "DISCARD"),
    ]:
        code, out = post([batch])

        items = out.get("use_first", [])
        item = items[0] if items else {}

        ok = (
            code == 200
            and item.get("disposition") == action
            and (
                case != "M6"
                or item.get("status") == "expired"
            )
        )

        check(
            case,
            ok,
            f'{item.get("disposition")}, {item.get("status")}',
        )

        # Existing filtering and validation tests

    code, out = post([
        meat(10),
        meat(10, status="consumed", batch_id=2),
    ])

    ids = [
        x["batch_id"]
        for x in out.get("use_first", [])
    ]

    check(
        "M7",
        code == 200 and ids == [1],
        f"returned batch ids {ids}",
    )

    expect_http("M8", [meat(None)], 400)

    expect_http(
        "M9",
        {"items": [], "top_n": "abc"},
        400,
    )

    expect_http("M10", b"{bad", 400)

       # New input validation tests: M11-M18

    expect_http("M11", None, 400)

    expect_http(
        "M12",
        {"items": "invalid"},
        400,
    )

    expect_http(
        "M13",
        {"items": [123]},
        400,
    )

    expect_http(
        "M14",
        {"items": [], "top_n": -1},
        400,
    )

    expect_http(
        "M15",
        {"items": [], "top_n": 2.5},
        400,
    )

    expect_http(
        "M16",
        [meat(True)],
        400,
    )

    expect_http(
        "M17",
        {
            "items": [],
            "events": [
                {
                    "category": "Dairy",
                    "quantity": -2,
                    "status": "discarded",
                }
            ],
        },
        400,
        "/api/analytics/summary",
    )

    invalid_date = meat(None)
    invalid_date["expiry_date"] = "2026-02-30"

    expect_http(
        "M18",
        [invalid_date],
        400,
    )

     # Case-insensitive status filtering

    code, out = post([
        meat(10, batch_id=1),
        meat(10, status="Consumed", batch_id=2),
        meat(10, status="Discarded", batch_id=3),
    ])

    ids = [
        x["batch_id"]
        for x in out.get("use_first", [])
    ]

    check(
        "M19",
        code == 200 and ids == [1],
        f"returned batch ids {ids}",
    )

    # Empty inventory and waste events

    code, out = post(
        {"items": [], "events": []},
        "/api/analytics/summary",
    )

    summary = out.get("summary", {})

    expected_empty = {
        "total_items": 0,
        "expired": 0,
        "expiring_soon": 0,
        "fresh": 0,
        "consumed_qty": 0,
        "discarded_qty": 0,
        "waste_rate_pct": 0,
    }

    check(
        "M20",
        code == 200
        and summary == expected_empty
        and out.get("discarded_by_category") == {},
        summary,
    )

       # Date-only expiry compatibility

    date_batch = meat(None)
    date_batch.pop("hours_to_expiry")

    date_batch["expiry_date"] = (
        date.today() + timedelta(days=4)
    ).isoformat()

    code, out = post([date_batch])

    items = out.get("use_first", [])
    item = items[0] if items else {}

    check(
        "M21",
        code == 200
        and len(items) == 1
        and item.get("status") == "fresh",
        f'HTTP {code}, status={item.get("status")}',
    )

        # Zero recommendation limit

    code, out = post({
        "items": [meat(24)],
        "top_n": 0,
    })

    check(
        "M22",
        code == 200 and out.get("use_first") == [],
        out.get("use_first"),
    )

       # Unknown API endpoint

    expect_http(
        "M23",
        {"items": []},
        404,
        "/api/unknown",
    )

       # Missing engine executable (simulated)

    with patch.object(
        api.subprocess,
        "run",
        side_effect=FileNotFoundError("Test executable missing"),
    ):
        expect_http(
            "M24",
            {"items": [meat(24)]},
            500,
        )

       # Engine timeout (simulated)

    with patch.object(
        api.subprocess,
        "run",
        side_effect=subprocess.TimeoutExpired(
            cmd="engine",
            timeout=10,
        ),
    ):
        expect_http(
            "M25",
            {"items": [meat(24)]},
            504,
        )

        # Expiry boundary regression tests

    boundary_cases = [
        (-1, "expired"),
        (0, "expiring_soon"),
        (24, "expiring_soon"),
        (71, "expiring_soon"),
        (72, "expiring_soon"),
        (73, "fresh"),
        (95, "fresh"),
        (96, "fresh"),
    ]

    for index, (hours, expected) in enumerate(
        boundary_cases,
        start=26,
    ):
        code, out = post([meat(hours)])

        items = out.get("use_first", [])
        item = items[0] if items else {}

        check(
            f"M{index}",
            code == 200
            and item.get("status") == expected,
            f'{hours}h -> {item.get("status")}',
        )


    # Waste analytics calculation

    code, out = post(
        {
            "items": [],
            "events": [
                {
                    "category": "Dairy",
                    "quantity": 3,
                    "status": "consumed",
                },
                {
                    "category": "Dairy",
                    "quantity": 1,
                    "status": "discarded",
                },
                {
                    "category": "FreshProduce",
                    "quantity": 2,
                    "status": "discarded",
                },
                {
                    "category": "Grains",
                    "quantity": 5,
                    "status": "consumed",
                },
            ],
        },
        "/api/analytics/summary",
    )

    summary = out.get("summary", {})

    check(
        "M34",
        code == 200
        and summary.get("consumed_qty") == 8
        and summary.get("discarded_qty") == 3
        and summary.get("waste_rate_pct") == 27.27
        and out.get("discarded_by_category") == {
            "Dairy": 1,
            "FreshProduce": 2,
        },
        summary,
    )

    # Additional malformed input tests

    expect_http(
        "M35",
        {"items": [], "events": "invalid"},
        400,
    )

    expect_http(
        "M36",
        {"items": [], "events": [123]},
        400,
    )

    expect_http(
        "M37",
        [meat(float("nan"))],
        400,
    )

    expect_http(
        "M38",
        [meat(float("inf"))],
        400,
    )

    # Invalid engine output (simulated)

    with patch.object(
        api.subprocess,
        "run",
        return_value=subprocess.CompletedProcess(
            args=["engine"],
            returncode=0,
            stdout="invalid json",
            stderr="",
        ),
    ):
        expect_http(
            "M39",
            {"items": [meat(24)]},
            500,
        )

finally:
    server.shutdown()
    server.server_close()
    thread.join(timeout=5)


# Final test summary and exit status

total = len(results)
passed = sum(ok for _, ok in results)
failed = total - passed

print("\n" + "=" * 45)
print("MEMBER 2 MODULE TEST SUMMARY")
print("=" * 45)
print(f"Total tests : {total}")
print(f"Passed      : {passed}")
print(f"Failed      : {failed}")
print(f"Success rate: {passed / total * 100:.2f}%")
print("=" * 45)

if failed:
    print("Failed cases:")

    for case, ok in results:
        if not ok:
            print(f" - {case}")

    sys.exit(1)

print("All module tests passed.")
sys.exit(0)
