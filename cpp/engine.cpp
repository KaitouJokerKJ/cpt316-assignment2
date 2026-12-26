#include <algorithm>
#include <cctype>
#include <cmath>
#include <ctime>
#include <iomanip>
#include <iostream>
#include <map>
#include <regex>
#include <sstream>
#include <string>
#include <vector>

using namespace std;

struct WasteEvent {
    string category;
    string status;
    double quantity = 0.0;
};

long daysSinceEpoch(string ymd) {
    tm t = {};
    istringstream ss(ymd);
    ss >> get_time(&t, "%Y-%m-%d");
    t.tm_hour = 12;
    time_t epoch = mktime(&t);
    return (long)(epoch / 86400);
}

bool hasKey(string block, string key) {
    regex r("\"" + key + "\"\\s*:");
    return regex_search(block, r);
}

string getString(string block, string key) {
    regex r("\"" + key + "\"\\s*:\\s*\"((?:[^\"\\\\]|\\\\.)*)\"");
    smatch m;
    if (!regex_search(block, m, r)) return "";
    string raw = m[1].str(), out = "";
    for (size_t i = 0; i < raw.size(); i++) {
        if (raw[i] == '\\' && i + 1 < raw.size()) {
            char c = raw[++i];
            if (c == 'n') out += '\n';
            else if (c == 't') out += '\t';
            else if (c == 'r') out += '\r';
            else out += c;
        } else out += raw[i];
    }
    return out;
}

double getNumber(string block, string key, double fallback) {
    regex r("\"" + key + "\"\\s*:\\s*(-?[0-9]+(?:\\.[0-9]+)?)");
    smatch m;
    if (regex_search(block, m, r)) return stod(m[1].str());
    return fallback;
}

string toLowerTrim(string s) {
    string out = "";
    for (int i = 0; i < (int)s.size(); i++) {
        char c = (char)tolower((unsigned char)s[i]);
        if (c != ' ' && c != '_' && c != '-') out += c;
    }
    return out;
}

string escapeJson(string s) {
    string out = "";
    for (int i = 0; i < (int)s.size(); i++) {
        if (s[i] == '\n') out += "\\n";
        else if (s[i] == '\t') out += "\\t";
        else if (s[i] == '\r') out += "\\r";
        else {
            if (s[i] == '"' || s[i] == '\\') out += '\\';
            out += s[i];
        }
    }
    return out;
}

vector<string> extractObjectsFromArrayAt(string text, size_t arrStart) {
    vector<string> result;
    int depth = 0;
    size_t objStart = string::npos;
    bool inString = false;
    for (size_t i = arrStart; i < text.size(); i++) {
        if (inString) {
            if (text[i] == '\\') i++;
            else if (text[i] == '"') inString = false;
        } else if (text[i] == '"') {
            inString = true;
        } else if (text[i] == '{') {
            if (depth == 0) objStart = i;
            depth++;
        } else if (text[i] == '}') {
            depth--;
            if (depth == 0 && objStart != string::npos) {
                result.push_back(text.substr(objStart, i - objStart + 1));
                objStart = string::npos;
            }
        } else if (text[i] == ']' && depth == 0) {
            break;
        }
    }
    return result;
}

vector<string> getObjects(string json, string key) {
    size_t pos = json.find("\"" + key + "\"");
    if (pos != string::npos) {
        size_t start = json.find('[', pos);
        if (start != string::npos) return extractObjectsFromArrayAt(json, start);
    }
    if (key == "items") {
        size_t firstNonSpace = json.find_first_not_of(" \t\r\n");
        if (firstNonSpace != string::npos && json[firstNonSpace] == '[') {
            return extractObjectsFromArrayAt(json, firstNonSpace);
        }
    }
    return {};
}

// Text belonging to the outer object only (skips items and events)
string topLevel(string json) {
    string out = "";
    int depth = 0;
    bool inString = false;
    size_t first = json.find_first_not_of(" \t\r\n");
    if (first == string::npos || json[first] != '{') return out;
    for (size_t i = first; i < json.size(); i++) {
        char c = json[i];
        if (inString) {
            if (depth == 1) out += c;
            if (c == '\\' && i + 1 < json.size()) {
                i++;
                if (depth == 1) out += json[i];
            } else if (c == '"') inString = false;
            continue;
        }
        if (c == '{' || c == '[') depth++;
        else if (c == '}' || c == ']') depth--;
        else {
            if (c == '"') inString = true;
            if (depth == 1) out += c;
        }
    }
    return out;
}

string systemDate() {
    time_t now = time(nullptr);
    char buf[11];
    strftime(buf, sizeof(buf), "%Y-%m-%d", localtime(&now));
    return buf;
}

class FoodBatch {
protected:
    int id;
    string name;
    string category;
    double weight_kg;
    double hours_to_expiry;
    double temp_c;
    string expiry_date;
    int discarded_count;
    int days_left;
    string status;

public:
    FoodBatch(int id, string name, string category, double weight_kg,
              double hours_to_expiry, double temp_c, string expiry_date,
              int discarded_count, int days_left) {
        this->id = id;
        this->name = name;
        this->category = category;
        this->weight_kg = weight_kg;
        this->hours_to_expiry = hours_to_expiry;
        this->temp_c = temp_c;
        this->expiry_date = expiry_date;
        this->discarded_count = discarded_count;
        this->days_left = days_left;

        if (hours_to_expiry < 0 || days_left < 0) status = "expired";
        else if (hours_to_expiry <= 72 || days_left <= 3) status = "expiring_soon";
        else status = "fresh";
    }

    virtual ~FoodBatch() {}

    int getId() { return id; }
    string getName() { return name; }
    string getCategory() { return category; }
    double getWeight() { return weight_kg; }
    double getHours() { return hours_to_expiry; }
    double getTemp() { return temp_c; }
    int getDaysLeft() { return days_left; }
    string getStatus() { return status; }

    double baseUrgency() {
        double daysEq = hours_to_expiry / 24.0;
        return 100.0 / (1.0 + exp(daysEq / 2.0));
    }

    double wasteBoost() {
        int c = min(discarded_count, 5);
        return 1.0 + 0.15 * c;
    }

    double tempPenalty(double safeTemp, double rate) {
        double diff = temp_c - safeTemp;
        if (diff < 0) diff = 0;
        return 1.0 + rate * diff;
    }

    virtual double riskScore() {
        double score = baseUrgency() * 1.0 * tempPenalty(4.0, 0.05) * wasteBoost();
        return round(score * 100.0) / 100.0;
    }

    virtual string recommendedAction() {
        if (hours_to_expiry <= 0 || days_left < 0) return "DISCARD";
        if (hours_to_expiry <= 48) return "MARKDOWN";
        return "DONATE";
    }
};

class ChilledMeat : public FoodBatch {
public:
    ChilledMeat(int id, string name, string category, double weight_kg,
                double hours_to_expiry, double temp_c, string expiry_date,
                int discarded_count, int days_left)
        : FoodBatch(id, name, category, weight_kg, hours_to_expiry, temp_c,
                    expiry_date, discarded_count, days_left) {}

    double riskScore() override {
        double score = baseUrgency() * 1.45 * tempPenalty(3.0, 0.14) * wasteBoost();
        return round(score * 100.0) / 100.0;
    }

    string recommendedAction() override {
        if (hours_to_expiry <= 0 || days_left < 0 || temp_c > 10.0) return "DISCARD";
        if (hours_to_expiry <= 36 || temp_c > 6.0) return "MARKDOWN";
        return "DONATE";
    }
};

class Dairy : public FoodBatch {
public:
    Dairy(int id, string name, string category, double weight_kg,
          double hours_to_expiry, double temp_c, string expiry_date,
          int discarded_count, int days_left)
        : FoodBatch(id, name, category, weight_kg, hours_to_expiry, temp_c,
                    expiry_date, discarded_count, days_left) {}

    double riskScore() override {
        double score = baseUrgency() * 1.35 * tempPenalty(4.0, 0.09) * wasteBoost();
        return round(score * 100.0) / 100.0;
    }

    string recommendedAction() override {
        if (hours_to_expiry <= 0 || days_left < 0 || temp_c > 12.0) return "DISCARD";
        if (hours_to_expiry <= 48 || temp_c > 7.0) return "MARKDOWN";
        return "DONATE";
    }
};

class FreshProduce : public FoodBatch {
public:
    FreshProduce(int id, string name, string category, double weight_kg,
                 double hours_to_expiry, double temp_c, string expiry_date,
                 int discarded_count, int days_left)
        : FoodBatch(id, name, category, weight_kg, hours_to_expiry, temp_c,
                    expiry_date, discarded_count, days_left) {}

    double riskScore() override {
        double score = baseUrgency() * 1.25 * tempPenalty(7.0, 0.04) * wasteBoost();
        return round(score * 100.0) / 100.0;
    }

    string recommendedAction() override {
        if (hours_to_expiry <= 0 || days_left < 0) return "DISCARD";
        if (hours_to_expiry <= 72) return "MARKDOWN";
        return "DONATE";
    }
};

class GenericBatch : public FoodBatch {
public:
    GenericBatch(int id, string name, string category, double weight_kg,
                 double hours_to_expiry, double temp_c, string expiry_date,
                 int discarded_count, int days_left)
        : FoodBatch(id, name, category, weight_kg, hours_to_expiry, temp_c,
                    expiry_date, discarded_count, days_left) {}

    double riskScore() override {
        double mult = 1.0;
        string norm = toLowerTrim(category);
        if (norm == "seafood") mult = 1.35;
        else if (norm == "bakery") mult = 1.25;
        else if (norm == "leftovers") mult = 1.40;
        double score = baseUrgency() * mult * tempPenalty(4.0, 0.05) * wasteBoost();
        return round(score * 100.0) / 100.0;
    }
};

class WasteTracker {
public:
    double consumed = 0.0;
    double discarded = 0.0;
    map<string, double> byCategory;

    void addEvent(WasteEvent e) {
        if (e.status == "consumed") {
            consumed += e.quantity;
        } else if (e.status == "discarded") {
            discarded += e.quantity;
            byCategory[e.category] += e.quantity;
        }
    }

    double wasteRate() {
        double total = consumed + discarded;
        if (total <= 0.0) return 0.0;
        return round((discarded / total) * 10000.0) / 100.0;
    }
};

bool compareBatches(FoodBatch* a, FoodBatch* b) {
    if (a->riskScore() != b->riskScore()) return a->riskScore() > b->riskScore();
    return a->getHours() < b->getHours();
}

int main() {
    stringstream buf;
    buf << cin.rdbuf();
    string input = buf.str();

    string settings = topLevel(input);
    string today = getString(settings, "today");
    if (today == "") today = systemDate();
    long todayDays = daysSinceEpoch(today);
    double defaultTemp = getNumber(settings, "ambient_temp_c", 4.0);

    vector<FoodBatch*> batches;
    vector<string> itemBlocks = getObjects(input, "items");
    for (int i = 0; i < (int)itemBlocks.size(); i++) {
        string block = itemBlocks[i];
        string expiry = getString(block, "expiry_date");
        bool hasHours = hasKey(block, "hours_to_expiry");
        if (expiry == "" && !hasHours) continue;

        int id = hasKey(block, "batch_id")
            ? (int)getNumber(block, "batch_id", 0)
            : (int)getNumber(block, "id", 0);

        string name = hasKey(block, "item_name")
            ? getString(block, "item_name")
            : getString(block, "name");

        string category = getString(block, "category");

        double qtyFallback = getNumber(block, "quantity", 1.0);
        double weight = hasKey(block, "weight_kg") ? getNumber(block, "weight_kg", qtyFallback) : qtyFallback;

        int daysLeft = 0;
        if (expiry == "") {
            daysLeft = (int)floor(getNumber(block, "hours_to_expiry", 72.0) / 24.0);
        } else {
            daysLeft = (int)(daysSinceEpoch(expiry) - todayDays);
        }

        double hours = hasHours ? getNumber(block, "hours_to_expiry", daysLeft * 24.0) : daysLeft * 24.0;

        double temp = defaultTemp;
        if (hasKey(block, "ambient_temp_c")) temp = getNumber(block, "ambient_temp_c", defaultTemp);
        else if (hasKey(block, "temp_c")) temp = getNumber(block, "temp_c", defaultTemp);

        int discardedCount = (int)getNumber(block, "discarded_count", 0);
        string normCat = toLowerTrim(category);

        FoodBatch* b = nullptr;
        if (normCat == "meat" || normCat == "chilledmeat") {
            b = new ChilledMeat(id, name, category, weight, hours, temp, expiry, discardedCount, daysLeft);
        } else if (normCat == "dairy") {
            b = new Dairy(id, name, category, weight, hours, temp, expiry, discardedCount, daysLeft);
        } else if (normCat == "produce" || normCat == "freshproduce") {
            b = new FreshProduce(id, name, category, weight, hours, temp, expiry, discardedCount, daysLeft);
        } else {
            b = new GenericBatch(id, name, category, weight, hours, temp, expiry, discardedCount, daysLeft);
        }
        batches.push_back(b);
    }

    WasteTracker tracker;
    vector<string> eventBlocks = getObjects(input, "events");
    for (int i = 0; i < (int)eventBlocks.size(); i++) {
        WasteEvent e;
        e.category = getString(eventBlocks[i], "category");
        e.status = getString(eventBlocks[i], "status");
        e.quantity = getNumber(eventBlocks[i], "quantity", 0.0);
        tracker.addEvent(e);
    }

    sort(batches.begin(), batches.end(), compareBatches);

    int expiredCount = 0;
    int soonCount = 0;
    int freshCount = 0;
    for (int i = 0; i < (int)batches.size(); i++) {
        if (batches[i]->getStatus() == "expired") expiredCount++;
        else if (batches[i]->getStatus() == "expiring_soon") soonCount++;
        else freshCount++;
    }

    cout << "{\n";
    cout << "  \"today\": \"" << today << "\",\n";
    cout << "  \"summary\": {\n";
    cout << "    \"total_items\": " << batches.size() << ",\n";
    cout << "    \"expired\": " << expiredCount << ",\n";
    cout << "    \"expiring_soon\": " << soonCount << ",\n";
    cout << "    \"fresh\": " << freshCount << ",\n";
    cout << "    \"consumed_qty\": " << tracker.consumed << ",\n";
    cout << "    \"discarded_qty\": " << tracker.discarded << ",\n";
    cout << "    \"waste_rate_pct\": " << tracker.wasteRate() << "\n";
    cout << "  },\n";
    cout << "  \"discarded_by_category\": {";
    bool first = true;
    for (auto& pair : tracker.byCategory) {
        if (!first) cout << ",";
        cout << "\"" << escapeJson(pair.first) << "\":" << pair.second;
        first = false;
    }
    cout << "},\n";
    cout << "  \"recommendations\": [\n";
    for (int i = 0; i < (int)batches.size(); i++) {
        FoodBatch* b = batches[i];
        cout << "    {"
             << "\"id\":" << b->getId() << ","
             << "\"batch_id\":" << b->getId() << ","
             << "\"name\":\"" << escapeJson(b->getName()) << "\","
             << "\"item_name\":\"" << escapeJson(b->getName()) << "\","
             << "\"category\":\"" << escapeJson(b->getCategory()) << "\","
             << "\"quantity\":" << b->getWeight() << ","
             << "\"weight_kg\":" << b->getWeight() << ","
             << "\"hours_to_expiry\":" << b->getHours() << ","
             << "\"temp_c\":" << b->getTemp() << ","
             << "\"ambient_temp_c\":" << b->getTemp() << ","
             << "\"days_left\":" << b->getDaysLeft() << ","
             << "\"status\":\"" << b->getStatus() << "\","
             << "\"disposition\":\"" << b->recommendedAction() << "\","
             << "\"priority_score\":" << b->riskScore()
             << "}";
        if (i + 1 < (int)batches.size()) cout << ",";
        cout << "\n";
    }
    cout << "  ]\n}\n";

    for (int i = 0; i < (int)batches.size(); i++) {
        delete batches[i];
    }
    return 0;
}