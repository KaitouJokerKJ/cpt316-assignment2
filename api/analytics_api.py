
import json
import math
import os
import subprocess
from datetime import date
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ENGINE_BIN = (
    Path(__file__).resolve().parent.parent
    / "cpp"
    / ("engine.exe" if os.name == "nt" else "engine")
)

ENGINE_TIMEOUT = 10

VALID_ENDPOINTS = {
    "/api/expiry/score",
    "/api/analytics/summary",
    "/api/recommendations",
}


def is_valid_number(value):
    if isinstance(value, bool):
        return False

    if not isinstance(value, (int, float)):
        return False

    try:
        return math.isfinite(value)
    except (OverflowError, ValueError):
        return False


def run_engine(payload: dict) -> dict:
    proc = subprocess.run(
        [str(ENGINE_BIN)],
        input=json.dumps(
            payload,
            ensure_ascii=False,
            allow_nan=False,
        ),
        text=True,
        encoding="utf-8",
        capture_output=True,
        check=True,
        timeout=ENGINE_TIMEOUT,
    )

    result = json.loads(proc.stdout)

    required_keys = {
        "today",
        "summary",
        "discarded_by_category",
        "recommendations",
    }

    if not isinstance(result, dict):
        raise ValueError("Invalid engine response structure")

    if not required_keys.issubset(result):
        raise ValueError("Incomplete engine response")

    if not isinstance(result["recommendations"], list):
        raise ValueError("Invalid recommendations structure")

    return result


class Handler(BaseHTTPRequestHandler):

    def _send_json(self, code: int, data: dict):
        body = json.dumps(data).encode("utf-8")

        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):

        # 1. Validate endpoint
        if self.path not in VALID_ENDPOINTS:
            self._send_json(404, {"error": "Not found"})
            return

        # 2. Parse JSON request
        try:
            length = int(self.headers.get("Content-Length", 0))

            if length < 0:
                raise ValueError("Invalid Content-Length")

            raw = self.rfile.read(length) if length > 0 else b"{}"
            payload = json.loads(raw.decode("utf-8"))

        except (ValueError, UnicodeDecodeError) as exc:
            self._send_json(
                400,
                {
                    "error": "Invalid JSON payload",
                    "detail": str(exc),
                },
            )
            return

        # 3. Preserve support for array-based requests
        if isinstance(payload, list):
            payload = {"items": payload}

        if not isinstance(payload, dict):
            self._send_json(
                400,
                {"error": "Payload must be an object or array"},
            )
            return

        # 4. Validate items and events
        items = payload.get("items", [])
        events = payload.get("events", [])

        if not isinstance(items, list):
            self._send_json(
                400,
                {"error": "items must be an array"},
            )
            return

        if not isinstance(events, list):
            self._send_json(
                400,
                {"error": "events must be an array"},
            )
            return

        active_items = []

        for item in items:

            if not isinstance(item, dict):
                self._send_json(
                    400,
                    {"error": "Each item must be an object"},
                )
                return

            status = item.get("status", "")

            if not isinstance(status, str):
                self._send_json(
                    400,
                    {"error": "Item status must be a string"},
                )
                return

            # Exclude inactive batches regardless of letter case
            if status.strip().lower() in (
                "consumed",
                "discarded",
            ):
                continue

            hours = item.get("hours_to_expiry")
            expiry = item.get("expiry_date")

            # Support hours-based and date-based expiry
            if hours is not None:

                if not is_valid_number(hours):
                    self._send_json(
                        400,
                        {
                            "error": "Invalid hours_to_expiry",
                            "batch_id": item.get("batch_id"),
                        },
                    )
                    return

            elif not expiry:
                self._send_json(
                    400,
                    {
                        "error": "Missing hours_to_expiry",
                        "batch_id": item.get("batch_id"),
                    },
                )
                return

            if expiry is not None:
                try:
                    if not isinstance(expiry, str):
                        raise ValueError()

                    parsed_date = date.fromisoformat(expiry)

                    if parsed_date.isoformat() != expiry:
                        raise ValueError()

                except (TypeError, ValueError):
                    self._send_json(
                        400,
                        {
                            "error": "Invalid expiry_date",
                            "batch_id": item.get("batch_id"),
                        },
                    )
                    return

            # Validate supported numeric fields
            numeric_fields = (
                "weight_kg",
                "quantity",
                "temp_c",
                "ambient_temp_c",
                "discarded_count",
            )

            for field in numeric_fields:

                if field not in item:
                    continue

                value = item[field]

                if not is_valid_number(value):
                    self._send_json(
                        400,
                        {
                            "error": f"Invalid {field}",
                            "batch_id": item.get("batch_id"),
                        },
                    )
                    return

                if field in (
                    "weight_kg",
                    "quantity",
                    "discarded_count",
                ) and value < 0:
                    self._send_json(
                        400,
                        {"error": f"{field} cannot be negative"},
                    )
                    return

            active_items.append(item)

        # 5. Validate waste events
        for event in events:

            if not isinstance(event, dict):
                self._send_json(
                    400,
                    {"error": "Each event must be an object"},
                )
                return

            quantity = event.get("quantity", 0)

            if not is_valid_number(quantity) or quantity < 0:
                self._send_json(
                    400,
                    {"error": "Invalid event quantity"},
                )
                return

        payload["items"] = active_items
        payload["events"] = events

        # 6. Validate recommendation limit
        raw_top_n = payload.get("top_n", 5)

        try:
            if isinstance(raw_top_n, bool):
                raise ValueError()

            top_n = int(raw_top_n)

            if isinstance(raw_top_n, float):
                if not raw_top_n.is_integer():
                    raise ValueError()

            if top_n < 0:
                raise ValueError()

        except (TypeError, ValueError, OverflowError):
            self._send_json(
                400,
                {
                    "error": "top_n must be a non-negative whole number"
                },
            )
            return

        # Reject non-finite JSON values anywhere in the payload
        try:
            json.dumps(payload, allow_nan=False)
        except (TypeError, ValueError, OverflowError):
            self._send_json(
                400,
                {"error": "Invalid JSON values"},
            )
            return

        # 7. Execute C++ engine
        try:
            result = run_engine(payload)

            if self.path == "/api/expiry/score":
                self._send_json(
                    200,
                    {
                        "today": result["today"],
                        "recommendations": result["recommendations"],
                    },
                )

            elif self.path == "/api/analytics/summary":
                self._send_json(
                    200,
                    {
                        "today": result["today"],
                        "summary": result["summary"],
                        "discarded_by_category": (
                            result["discarded_by_category"]
                        ),
                    },
                )

            elif self.path == "/api/recommendations":
                self._send_json(
                    200,
                    {
                        "today": result["today"],
                        "use_first": (
                            result["recommendations"][:top_n]
                        ),
                    },
                )

        except subprocess.TimeoutExpired:
            self._send_json(
                504,
                {"error": "Engine execution timed out"},
            )

        except FileNotFoundError:
            self._send_json(
                500,
                {"error": "C++ engine executable not found"},
            )

        except subprocess.CalledProcessError as exc:
            self._send_json(
                500,
                {
                    "error": "Engine failed",
                    "detail": exc.stderr,
                },
            )

        except (ValueError, KeyError, TypeError, OSError):
            self._send_json(
                500,
                {"error": "Invalid engine response or execution failure"},
            )


if __name__ == "__main__":
    server = ThreadingHTTPServer(
        ("127.0.0.1", 8081),
        Handler,
    )

    print(
        "Member 2 Analytics API listening on "
        "http://127.0.0.1:8081"
    )

    server.serve_forever()
