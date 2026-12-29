from app import create_database, view_food, add_food

# Add sample food records for demonstration
def seed_database():

    create_database()

    # Sample food batches with different categories and expiry times
    sample_food = [
        ("Milk", "Dairy", 1.5, 48.0, 4.0, "Available"),
        ("Chicken", "ChilledMeat", 2.0, 7.6, 5.0, "Available"),
        ("Apple", "FreshProduce", 1.0, 72.5, 20.0, "Available"),
        ("Cheese", "Dairy", 0.5, 12.0, 4.0, "Available"),
        ("Yogurt", "Dairy", 0.5, 16.5, 4.0, "Available"),
        ("Salmon", "Seafood", 1.2, 7.5, 3.0, "Available"),
        ("Banana", "FreshProduce", 1.5, 96.0, 25.0, "Available"),
        ("Bread", "Bakery", 0.8, 30.0, 25.0, "Available"),

        # Consumed food
        ("Cheese Slices", "Dairy", 0.4, 50.0, 4.0, "Consumed"),
        ("Carrot", "FreshProduce", 0.6, 120.0, 4.0, "Consumed"),
        ("Sandwich", "Bakery", 0.3, 4.0, 22.0, "Consumed"),

        # Discarded food
        ("Beef", "Meat", 1.0, -5.0, 5.0, "Discarded"),
        ("Prawns", "Seafood", 0.7, -2.0, 4.0, "Discarded"),
        ("Fried Rice", "Leftovers", 0.5, -10.0, 25.0, "Discarded")
    ]

    # Check existing food to prevent duplicate demo records
    existing_food = {
        (food[1].lower(), food[2].lower())
        for food in view_food()
    }

    added_count = 0

    for food in sample_food:
        food_key = (food[0].lower(), food[1].lower())

        if food_key not in existing_food:
            add_food(*food)
            existing_food.add(food_key)
            added_count += 1

    print(f"{added_count} new food records added!")
    print(f"Total food batches: {len(view_food())}")


if __name__ == "__main__":
    seed_database()