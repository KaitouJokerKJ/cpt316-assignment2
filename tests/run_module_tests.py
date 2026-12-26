import json, sys, threading
import urllib.request, urllib.error
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent.parent / "api"))
import analytics_api as api

server = api.ThreadingHTTPServer(("127.0.0.1", 8099), api.Handler)
api.Handler.log_message = lambda *args: None
threading.Thread(target=server.serve_forever, daemon=True).start()

def post(body):
    data = body if isinstance(body, bytes) else json.dumps(body).encode()
    try:
        with urllib.request.urlopen("http://127.0.0.1:8099/api/recommendations", data=data) as r:
            return r.status, json.load(r)
    except urllib.error.HTTPError as e:
        return e.code, json.load(e)

def meat(hours, temp=4, status="fresh", batch_id=1):
    return {"batch_id": batch_id, "item_name": "Chicken", "category": "Meat",
            "weight_kg": 1, "hours_to_expiry": hours, "ambient_temp_c": temp, "status": status}

def check(case, passed, got):
    print(case, "PASS" if passed else "FAIL", got)

for case, batch, action in [("M4", meat(100), "DONATE"), ("M5", meat(100, 30), "DISCARD"), ("M6", meat(-5), "DISCARD")]:
    code, out = post([batch])
    item = out["use_first"][0]
    ok = code == 200 and item["disposition"] == action and (case != "M6" or item["status"] == "expired")
    check(case, ok, f'{item["disposition"]}, {item["status"]}')

code, out = post([meat(10), meat(10, status="consumed", batch_id=2)])
ids = [x["batch_id"] for x in out["use_first"]]
check("M7", code == 200 and ids == [1], f"returned batch ids {ids}")

for case, body in [("M8", [meat(None)]), ("M9", {"items": [], "top_n": "abc"}), ("M10", b"{bad")]:
    code, out = post(body)
    check(case, code == 400, f"HTTP {code}")

server.shutdown()