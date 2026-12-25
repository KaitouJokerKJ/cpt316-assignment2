from app import create_database, view_food, add_food

# Add sample food records for demonstration
def seed_database():

    create_database()

    # Avoid adding duplicate demo records
    existing_food = view_food()

    if existing_food:
        print("Database already contains food records.")
        print("Skipping demo data.")
        return

    # Add sample food batches
    sample_food = [
        ("Milk", "Dairy", 1.5, 48.0, 4.0, "Available"),
        ("Chicken", "ChilledMeat", 2.0, 7.6, 5.0, "Available"),
        ("Apple", "FreshProduce", 1.0, 72.5, 20.0, "Available"),
        ("Cheese", "Dairy", 0.5, 12.0, 4.0, "Available")
    ]

    for food in sample_food:
        add_food(*food)

    print("Sample food records added successfully!")


if __name__ == "__main__":
    seed_database()
