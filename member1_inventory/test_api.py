import unittest
import tempfile
from pathlib import Path

import app as inventory
from api import api


class TestFreshTrackAPI(unittest.TestCase):

    def setUp(self):
        self.temp_folder = tempfile.TemporaryDirectory()

        self.original_path = inventory.database_path

        inventory.database_path = (
            Path(self.temp_folder.name) / "test.db"
        )

        inventory.create_database()
        self.client = api.test_client()

    def tearDown(self):
        inventory.database_path = self.original_path
        self.temp_folder.cleanup()

    def add_test_food(self):
        food = {
            "item_name": "Apple",
            "category": "FreshProduce",
            "weight_kg": 1.0,
            "hours_to_expiry": 48.5,
            "ambient_temp_c": 20.0,
            "status": "Available"
        }

        response = self.client.post("/batches", json=food)

        self.assertEqual(response.status_code, 201)

        return response.get_json()["batch_id"]

    # Test 1: View inventory
    def test_get_food(self):
        response = self.client.get("/batches")

        self.assertEqual(response.status_code, 200)
        self.assertEqual(response.get_json(), [])

    # Test 2: Add valid food
    def test_add_food(self):
        self.add_test_food()

        response = self.client.get("/batches")
        foods = response.get_json()

        self.assertEqual(len(foods), 1)
        self.assertEqual(foods[0]["item_name"], "Apple")

    # Test 3: Reject negative weight
    def test_invalid_weight(self):
        food = {
            "item_name": "Banana",
            "category": "FreshProduce",
            "weight_kg": -5.0,
            "hours_to_expiry": 24.0,
            "ambient_temp_c": 25.0,
            "status": "Available"
        }

        response = self.client.post("/batches", json=food)

        self.assertEqual(response.status_code, 400)
        self.assertEqual(
            self.client.get("/batches").get_json(), []
        )

    # Test 4: Update food
    def test_update_food(self):
        batch_id = self.add_test_food()

        response = self.client.patch(
            f"/batches/{batch_id}",
            json={
                "weight_kg": 0.5,
                "status": "Consumed"
            }
        )

        self.assertEqual(response.status_code, 200)

        foods = self.client.get("/batches").get_json()

        self.assertEqual(foods[0]["weight_kg"], 0.5)
        self.assertEqual(foods[0]["status"], "Consumed")

    # Test 5: Delete food
    def test_delete_food(self):
        batch_id = self.add_test_food()

        response = self.client.delete(
            f"/batches/{batch_id}"
        )

        self.assertEqual(response.status_code, 200)

        foods = self.client.get("/batches").get_json()

        self.assertEqual(len(foods), 0)

    # Test 6: Food ID does not exist
    def test_food_not_found(self):
        response = self.client.delete("/batches/999")

        self.assertEqual(response.status_code, 404)


if __name__ == "__main__":
    unittest.main(verbosity=2)
