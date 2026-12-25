from flask import Flask, jsonify, request
from app import (
    create_database,
    view_food,
    add_food,
    validate_food,
    delete_food,
    update_food_details
)

# Set up the Flask application
api = Flask(__name__)

# GET - Retrieve all food batches from the database
@api.route("/batches", methods=["GET"])
def get_batches():

    foods = view_food()
    food_list = []

    # Convert the database records into JSON-friendly dictionaries
    for food in foods:
        food_data = {
            "batch_id": food[0],
            "item_name": food[1],
            "category": food[2],
            "weight_kg": food[3],
            "hours_to_expiry": food[4],
            "ambient_temp_c": food[5],
            "status": food[6]
        }

        food_list.append(food_data)

    return jsonify(food_list)


# POST - Add a new food batch into the database
@api.route("/batches", methods=["POST"])
def create_batch():

    # Get the food details sent by the user
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON data"}), 400

    # Check whether all required fields are provided
    required_fields = [
        "item_name",
        "category",
        "weight_kg",
        "hours_to_expiry",
        "ambient_temp_c",
        "status"
    ]

    for field in required_fields:
        if field not in data:
            return jsonify({"error": f"Missing field: {field}"}), 400

    # Get the values from the request
    item_name = data["item_name"]
    category = data["category"]
    weight = data["weight_kg"]
    hours = data["hours_to_expiry"]
    temperature = data["ambient_temp_c"]
    status = data["status"]

    # Check whether the food information is valid
    if not validate_food(
        item_name, category, weight, hours, temperature, status
    ):
        return jsonify({"error": "Invalid food information"}), 400

    # Add the food batch and get its assigned ID
    batch_id = add_food(
        item_name, category, weight, hours, temperature, status
    )

    return jsonify({
        "message": "Food added successfully",
        "batch_id": batch_id
    }), 201


# PATCH - Update selected details of an existing food batch
@api.route("/batches/<int:batch_id>", methods=["PATCH"])
def update_batch(batch_id):

    # Get the details that need to be updated
    data = request.get_json(silent=True)

    if not isinstance(data, dict) or not data:
        return jsonify({"error": "Invalid JSON data"}), 400

    # Validate and update the selected fields
    result = update_food_details(batch_id, data)

    # Return an error if the batch does not exist
    if result == "not_found":
        return jsonify({"error": "Food not found"}), 404

    # Return an error if the new information is invalid
    if result == "invalid":
        return jsonify({"error": "Invalid food information"}), 400

    return jsonify({
        "message": "Food updated successfully",
        "batch_id": batch_id,
        "updated_fields": list(data.keys())
    }), 200


# DELETE - Remove a food batch using its ID
@api.route("/batches/<int:batch_id>", methods=["DELETE"])
def delete_batch(batch_id):

    # Retrieve existing food records
    foods = view_food()

    # Check whether the selected food batch exists
    food_exists = any(food[0] == batch_id for food in foods)

    if not food_exists:
        return jsonify({"error": "Food not found"}), 404

    # Delete the selected food batch
    delete_food(batch_id)

    return jsonify({
        "message": "Food deleted successfully",
        "batch_id": batch_id
    }), 200


# Run the Flask API server
if __name__ == "__main__":
    create_database()
    api.run(debug=True)