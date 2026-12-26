# FreshTrack Analytics Engine & API (CPT316)

Run: python api/analytics_api.py (POST on http://127.0.0.1:8081)
Endpoints: /api/expiry/score, /api/analytics/summary, /api/recommendations
Errors: HTTP 400 on invalid JSON, 501 on GET
Build: g++ -std=c++17 -O2 cpp/engine.cpp -o cpp/engine.exe -static
Verify: python tests/test_e2e_contracts.py

For Node Red
Run: npm start