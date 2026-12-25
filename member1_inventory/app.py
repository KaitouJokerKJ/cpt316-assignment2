import sqlite3
import math
from pathlib import Path

database_path = Path(__file__).with_name("freshtrack.db")

# Create the SQLite database and food batches table
def create_database():
    connection = sqlite3.connect(database_path)
    cursor = connection.cursor()

    cursor.execute("""
    CREATE TABLE IF NOT EXISTS food_batches (
        batch_id INTEGER PRIMARY KEY AUTOINCREMENT,
        item_name TEXT NOT NULL,
        category TEXT NOT NULL,
        weight_kg REAL NOT NULL,
        hours_to_expiry REAL NOT NULL,
        ambient_temp_c REAL NOT NULL,
        status TEXT NOT NULL
    )
    """)

    connection.commit()
    connection.close()

    print("FreshTrack database ready!")

# Check whether the food information is valid
def validate_food(item_name, category, weight_kg, hours_to_expiry, ambient_temp_c, status):

    if not isinstance(item_name, str) or item_name.strip() == "":
        print("Error: Food name cannot be empty!")
        return False

    if not isinstance(category, str) or category.strip() == "":
        print("Error: Food category cannot be empty!")
        return False

     # Weight must be a positive number
    if type(weight_kg) not in (int, float) or not math.isfinite(weight_kg) or weight_kg <= 0:
        print("Error: Weight must be a positive number!")
        return False

    # Allow decimal and negative hours for expired food
    if type(hours_to_expiry) not in (int, float) or not math.isfinite(hours_to_expiry):
        print("Error: Expiry hours must be a valid number!")
        return False

    if type(ambient_temp_c) not in (int, float) or not math.isfinite(ambient_temp_c):
        print("Error: Temperature must be a valid number!")
        return False

    # Only allow these three food statuses
    if status not in ("Available", "Consumed", "Discarded"):
        print("Error: Invalid food status!")
        return False

    return True

# Add a new food batch into the database
def add_food(item_name, category, weight_kg, hours_to_expiry, ambient_temp_c, status):

    # Check the input before saving
    if not validate_food(item_name, category, weight_kg, hours_to_expiry, ambient_temp_c, status):
        return

    connection = sqlite3.connect(database_path)
    cursor = connection.cursor()

    cursor.execute("""
    INSERT INTO food_batches
    (item_name, category, weight_kg, hours_to_expiry, ambient_temp_c, status)
    VALUES (?, ?, ?, ?, ?, ?)
    """, (item_name, category, weight_kg, hours_to_expiry, ambient_temp_c, status))

    # Get the ID assigned to the new batch
    new_batch_id = cursor.lastrowid

    connection.commit()
    connection.close()

    print("Food added successfully!")
    return new_batch_id

# Retrieve all food records from the database
def view_food():
    connection = sqlite3.connect(database_path)
    cursor = connection.cursor()

    cursor.execute("SELECT * FROM food_batches")

    food_records = cursor.fetchall()

    connection.close()

    return food_records

# Find available food that is close to expiry
def filter_near_expiry(food_records, threshold_hours=24):

    expiring_food = []

    for food in food_records:
        hours_left = food[4]
        status = food[6]

        # Check whether the food expires within the selected hours
        if 0 <= hours_left <= threshold_hours and status == "Available":
            expiring_food.append(food)

    return expiring_food

# Update the weight of a selected food batch
def update_food(batch_id, new_weight):

    if type(new_weight) not in (int, float) or not math.isfinite(new_weight) or new_weight <= 0:
        print("Error: Weight must be a positive number!")
        return

    connection = sqlite3.connect(database_path)
    cursor = connection.cursor()

    cursor.execute("""
    UPDATE food_batches
    SET weight_kg = ?
    WHERE batch_id = ?
    """, (new_weight, batch_id))

    updated_rows = cursor.rowcount

    connection.commit()
    connection.close()

    # Check whether the batch was found
    if updated_rows > 0:
        print("Food updated successfully!")
    else:
        print("Food not found!")

# Delete a food batch using its ID
def delete_food(batch_id):
    connection = sqlite3.connect(database_path)
    cursor = connection.cursor()

    cursor.execute("""
    DELETE FROM food_batches
    WHERE batch_id = ?
    """, (batch_id,))

    deleted_rows = cursor.rowcount

    connection.commit()
    connection.close()

    if deleted_rows > 0:
        print("Food deleted successfully!")
    else:
        print("Food not found!")

# Calculate waste percentages for each food category
def calculate_waste_rate(food_records):

    categories = {}

    # Group the recorded weights by category
    for food in food_records:
        category = food[2]
        weight = food[3]
        status = food[6]

        if category not in categories:
            categories[category] = {
                "total_weight": 0,
                "wasted_weight": 0
            }

        categories[category]["total_weight"] += weight

        # Count the batch weight as waste if discarded
        if status == "Discarded":
            categories[category]["wasted_weight"] += weight

    waste_rates = {}

    # Calculate discarded weight as a percentage of total weight
    for category, data in categories.items():
        total = data["total_weight"]
        wasted = data["wasted_weight"]

        if total > 0:
            waste_rates[category] = round((wasted / total) * 100, 2)
        else:
            waste_rates[category] = 0

    return waste_rates

# Change the status of a food batch
def update_food_status(batch_id, new_status):

    if new_status not in ("Available", "Consumed", "Discarded"):
        print("Error: Invalid food status!")
        return False

    connection = sqlite3.connect(database_path)
    cursor = connection.cursor()

    cursor.execute("""
    UPDATE food_batches
    SET status = ?
    WHERE batch_id = ?
    """, (new_status, batch_id))

    updated_rows = cursor.rowcount

    connection.commit()
    connection.close()

    if updated_rows > 0:
        print("Food status updated successfully!")
        return True
    else:
        print("Food not found!")
        return False

# Update selected food details without changing the other fields
def update_food_details(batch_id, changes):

    allowed_fields = {
        "item_name",
        "category",
        "weight_kg",
        "hours_to_expiry",
        "ambient_temp_c",
        "status"
    }

    if not isinstance(changes, dict) or not changes:
        return "invalid"

    if not set(changes).issubset(allowed_fields):
        return "invalid"

    connection = sqlite3.connect(database_path)

    try:
        cursor = connection.cursor()

        # Retrieve the existing details of the selected food
        cursor.execute("""
        SELECT item_name, category, weight_kg,
               hours_to_expiry, ambient_temp_c, status
        FROM food_batches
        WHERE batch_id = ?
        """, (batch_id,))

        food = cursor.fetchone()

        if food is None:
            return "not_found"

        fields = [
            "item_name", "category", "weight_kg",
            "hours_to_expiry", "ambient_temp_c", "status"
        ]

        # Combine the existing details with the new values
        food_data = dict(zip(fields, food))
        food_data.update(changes)

        # Validate the updated information before saving
        if not validate_food(
            food_data["item_name"],
            food_data["category"],
            food_data["weight_kg"],
            food_data["hours_to_expiry"],
            food_data["ambient_temp_c"],
            food_data["status"]
        ):
            return "invalid"

        # Save the updated details into the database
        cursor.execute("""
        UPDATE food_batches
        SET item_name = ?,
            category = ?,
            weight_kg = ?,
            hours_to_expiry = ?,
            ambient_temp_c = ?,
            status = ?
        WHERE batch_id = ?
        """, (
            food_data["item_name"],
            food_data["category"],
            food_data["weight_kg"],
            food_data["hours_to_expiry"],
            food_data["ambient_temp_c"],
            food_data["status"],
            batch_id
        ))

        connection.commit()

        return "success"

    finally:
        connection.close()

# Run the program to display inventory and waste information
if __name__ == "__main__":

    create_database()

    # Retrieve all saved food batches
    foods = view_food()

    for food in foods:
        print(food)

    # Check available food expiring within 24 hours
    expiring_soon = filter_near_expiry(foods, 24)

    print("Food expiring within 24 hours:")

    for food in expiring_soon:
        print(food)

    # Calculate waste rates using the database records
    waste_rates = calculate_waste_rate(sample_food)

    print("Waste rates by category:")

    for category, rate in waste_rates.items():
        print(f"{category}: {rate}%")

    print("FreshTrack program completed successfully!")