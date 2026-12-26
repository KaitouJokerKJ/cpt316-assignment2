import json
import subprocess
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

ENGINE_BIN = Path(__file__).resolve().parent.parent / "cpp" / "engine"

def run_engine(payload: dict) -> dict:
    proc = subprocess.run(
        [str(ENGINE_BIN)],
        input=json.dumps(payload, ensure_ascii=False),
        text=True,
        encoding="utf-8",
        capture_output=True,
        check=True,
    )
    return json.loads(proc.stdout)

class Handler(BaseHTTPRequestHandler):
    def _send_json(self, code: int, data: dict):
        body = json.dumps(data).encode("utf-8")
        self.send_response(code)
        self.send_header("Content-Type", "application/json")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_POST(self):
        try:
            length = int(self.headers.get("Content-Length", 0))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            payload = json.loads(raw.decode("utf-8"))
        except (ValueError, UnicodeDecodeError, json.JSONDecodeError) as exc:
            self._send_json(400, {"error": "Invalid JSON payload", "detail": str(exc)})
            return
        if isinstance(payload, list):
            payload = {"items": payload}
        payload["items"] = [x for x in payload.get("items", [])
                            if x.get("status") not in ("consumed", "discarded")]
        for item in payload["items"]:
            hours = item.get("hours_to_expiry")
            if not isinstance(hours, (int, float)) and not item.get("expiry_date"):
                self._send_json(400, {"error": "Missing hours_to_expiry", "batch_id": item.get("batch_id")})
                return
        try:
            top_n = int(payload.get("top_n", 5))
        except (TypeError, ValueError):
            self._send_json(400, {"error": "top_n must be a whole number"})
            return
        try:
            result = run_engine(payload)
            if self.path == "/api/expiry/score":
                self._send_json(200, {"today": result["today"], "recommendations": result["recommendations"]})
            elif self.path == "/api/analytics/summary":
                self._send_json(200, {
                    "today": result["today"],
                    "summary": result["summary"],
                    "discarded_by_category": result["discarded_by_category"],
                })
            elif self.path == "/api/recommendations":
                self._send_json(200, {
                    "today": result["today"],
                    "use_first": result["recommendations"][:top_n],
                })
            else:
                self._send_json(404, {"error": "Not found"})
        except subprocess.CalledProcessError as exc:
            self._send_json(500, {"error": "Engine failed", "detail": exc.stderr})

if __name__ == "__main__":
    server = ThreadingHTTPServer(("127.0.0.1", 8081), Handler)
    print("Member 2 Analytics API listening on http://127.0.0.1:8081")
    server.serve_forever()