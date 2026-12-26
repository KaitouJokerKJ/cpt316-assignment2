#include <cassert>
#include <cstdio>
#include <iostream>
#include <string>

using namespace std;

static string run_engine(const string& json_input) {
    FILE* in = fopen("_test_input.json", "wb");
    assert(in != nullptr);
    fwrite(json_input.data(), 1, json_input.size(), in);
    fclose(in);

    FILE* pipe = _popen("cpp\\engine.exe < _test_input.json", "r");
    assert(pipe != nullptr);

    string output;
    char buf[4096];
    while (fgets(buf, sizeof(buf), pipe) != nullptr) {
        output += buf;
    }
    int rc = _pclose(pipe);
    remove("_test_input.json");
    assert(rc == 0);
    return output;
}

static void run_contract_object_check() {
    const string sample = R"({
      "today": "2026-12-25",
      "items": [
        {"id": 1, "name": "Milk", "category": "dairy", "quantity": 2, "expiry_date": "2026-12-23", "discarded_count": 2},
        {"id": 2, "name": "Chicken", "category": "meat", "quantity": 1.5, "expiry_date": "2026-12-26", "discarded_count": 1},
        {"id": 3, "name": "Apples", "category": "produce", "quantity": 3, "expiry_date": "2026-12-28", "discarded_count": 0},
        {"id": 4, "name": "Bread", "category": "bakery", "quantity": 1, "expiry_date": "2026-12-25", "discarded_count": 0},
        {"id": 5, "name": "Pasta", "category": "leftovers", "quantity": 1, "expiry_date": "2026-12-24", "discarded_count": 3},
        {"id": 6, "name": "Rice", "category": "pantry", "quantity": 5, "expiry_date": "2027-06-01", "discarded_count": 0}
      ],
      "events": [
        {"category": "dairy", "status": "discarded", "quantity": 2},
        {"category": "dairy", "status": "consumed", "quantity": 6},
        {"category": "produce", "status": "consumed", "quantity": 2}
      ]
    })";

    string out1 = run_engine(sample);
    string out2 = run_engine(sample);

    // Determinism + summary checks
    assert(out1 == out2);
    assert(out1.find("\"total_items\": 6") != string::npos);
    assert(out1.find("\"waste_rate_pct\": 20") != string::npos);
    assert(out1.find("\"dairy\":2") != string::npos);

    // Dispositions from polymorphic subclasses
    assert(out1.find("\"disposition\":\"DISCARD\"") != string::npos);
    assert(out1.find("\"disposition\":\"MARKDOWN\"") != string::npos);
    assert(out1.find("\"disposition\":\"DONATE\"") != string::npos);

    // Ranking order check
    auto pos_pasta = out1.find("\"name\":\"Pasta\"");
    auto pos_rice = out1.find("\"name\":\"Rice\"");
    assert(pos_pasta != string::npos && pos_rice != string::npos);
    assert(pos_pasta < pos_rice);
}

static void run_flask_array_check() {
    const string flask_array = R"([
      {
        "batch_id": 101,
        "item_name": "Beef Steak",
        "category": "Meat",
        "weight_kg": 1.2,
        "hours_to_expiry": 18,
        "ambient_temp_c": 8.5,
        "status": "expiring_soon"
      },
      {
        "batch_id": 102,
        "item_name": "Pork Chops",
        "category": "ChilledMeat",
        "weight_kg": 2.0,
        "hours_to_expiry": 96,
        "ambient_temp_c": 3.0,
        "status": "fresh"
      }
    ])";

    string out1 = run_engine(flask_array);
    string out2 = run_engine(flask_array);

    assert(out1 == out2);
    assert(out1.find("\"total_items\": 2") != string::npos);
    assert(out1.find("\"batch_id\":101") != string::npos);
    assert(out1.find("\"item_name\":\"Beef Steak\"") != string::npos);
    assert(out1.find("\"category\":\"Meat\"") != string::npos);
    assert(out1.find("\"ambient_temp_c\":8.5") != string::npos);
    assert(out1.find("\"batch_id\":102") != string::npos);
    assert(out1.find("\"item_name\":\"Pork Chops\"") != string::npos);
    assert(out1.find("\"category\":\"ChilledMeat\"") != string::npos);
    assert(out1.find("\"ambient_temp_c\":3") != string::npos);

    // Warm Meat batch should rank ahead of chilled ChilledMeat batch
    auto pos_beef = out1.find("\"item_name\":\"Beef Steak\"");
    auto pos_pork = out1.find("\"item_name\":\"Pork Chops\"");
    assert(pos_beef != string::npos && pos_pork != string::npos);
    assert(pos_beef < pos_pork);
}

int main() {
    run_contract_object_check();
    run_flask_array_check();

    cout << "tests_engine.cpp passed (6-item OOP + Flask array checks)." << endl;
    return 0;
}