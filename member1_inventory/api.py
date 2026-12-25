from flask import Flask, jsonify, request
from flask_cors import CORS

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

# Allow the local dashboard and Node-RED UI to access the API
CORS(api, resources={
    r"/batches.*": {
        "origins": [
            "http://localhost:5173",
            "http://127.0.0.1:5173",
            "http://localhost:1880",
            "http://127.0.0.1:1880"
        ]
    }
})

# Create the database table when the API starts
create_database()


# GET - Retrieve all food batches
@api.route("/batches", methods=["GET"])
def get_batches():

    foods = view_food()
    food_list = []

    # Convert database records into dictionaries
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


# POST - Add a new food batch
@api.route("/batches", methods=["POST"])
def create_batch():

    # Read the JSON data received
    data = request.get_json(silent=True)

    if not isinstance(data, dict):
        return jsonify({"error": "Invalid JSON data"}), 400

    # Check all required fields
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
            return jsonify({
                "error": f"Missing field: {field}"
            }), 400

    item_name = data["item_name"]
    category = data["category"]
    weight = data["weight_kg"]
    hours = data["hours_to_expiry"]
    temperature = data["ambient_temp_c"]
    status = data["status"]

    # Validate the food details
    if not validate_food(
        item_name, category, weight,
        hours, temperature, status
    ):
        return jsonify({
            "error": "Invalid food information"
        }), 400

    # Save the food batch and retrieve its ID
    batch_id = add_food(
        item_name, category, weight,
        hours, temperature, status
    )

    return jsonify({
        "message": "Food added successfully",
        "batch_id": batch_id
    }), 201


# PATCH - Update selected food details
@api.route("/batches/<int:batch_id>", methods=["PATCH"])
def update_batch(batch_id):

    data = request.get_json(silent=True)

    if not isinstance(data, dict) or not data:
        return jsonify({
            "error": "Invalid JSON data"
        }), 400

    # Update the requested fields after validation
    result = update_food_details(batch_id, data)

    if result == "not_found":
        return jsonify({
            "error": "Food not found"
        }), 404

    if result == "invalid":
        return jsonify({
            "error": "Invalid food information"
        }), 400

    return jsonify({
        "message": "Food updated successfully",
        "batch_id": batch_id,
        "updated_fields": list(data.keys())
    }), 200


# DELETE - Remove an existing food batch
@api.route("/batches/<int:batch_id>", methods=["DELETE"])
def delete_batch(batch_id):

    foods = view_food()

    # Check whether the batch exists
    food_exists = any(
        food[0] == batch_id for food in foods
    )

    if not food_exists:
        return jsonify({
            "error": "Food not found"
        }), 404

    delete_food(batch_id)

    return jsonify({
        "message": "Food deleted successfully",
        "batch_id": batch_id
    }), 200


# Start the Flask development server
if __name__ == "__main__":
    api.run(debug=True)