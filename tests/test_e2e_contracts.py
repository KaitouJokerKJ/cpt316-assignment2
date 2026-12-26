import json
import subprocess
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
ENGINE = ROOT / "cpp" / ("engine.exe" if Path("cpp/engine.exe").exists() else "engine")
FIXTURES = ROOT / "tests" / "fixtures"

def run_engine(payload: dict) -> dict:
    proc = subprocess.run(
        [str(ENGINE)],
        input=json.dumps(payload),
        text=True,
        capture_output=True,
        check=True,
    )
    return json.loads(proc.stdout)

def test_fixtures_contract():
    inv = json.loads((FIXTURES / "sample_inventory.json").read_text())
    ev = json.loads((FIXTURES / "sample_events.json").read_text())
    payload = {**inv, **ev}

    out = run_engine(payload)
    summary = out["summary"]
    recs = out["recommendations"]

    assert summary["total_items"] == 4
    assert summary["expired"] == 1        # Spinach (-1 day)
    assert summary["expiring_soon"] == 2  # Milk (+1), Yogurt (+3)
    assert summary["fresh"] == 1          # Rice
    assert summary["consumed_qty"] == 8.0
    assert summary["discarded_qty"] == 3.0
    assert summary["waste_rate_pct"] == 27.27

    by_name = {r["name"]: r for r in recs}
    assert by_name["Spinach"]["status"] == "expired"
    assert by_name["Milk"]["status"] == "expiring_soon"
    assert by_name["Yogurt"]["status"] == "expiring_soon"
    assert by_name["Rice"]["status"] == "fresh"
    assert recs[0]["priority_score"] >= recs[-1]["priority_score"]

def test_empty_events_no_division_by_zero():
    out = run_engine({
        "today": "2026-12-25",
        "items": [{"id": 1, "name": "Eggs", "category": "dairy", "quantity": 6, "expiry_date": "2026-12-25", "discarded_count": 0}],
        "events": [],
    })
    assert out["summary"]["waste_rate_pct"] == 0.0

if __name__ == "__main__":
    test_fixtures_contract()
    test_empty_events_no_division_by_zero()
    print("All contract tests passed.")