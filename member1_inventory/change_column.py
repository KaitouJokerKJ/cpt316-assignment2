
import sqlite3
from pathlib import Path

database_path = Path(__file__).with_name("freshtrack.db")

connection = sqlite3.connect(database_path)

try:
    with connection:
        old_sequence = connection.execute("""
            SELECT seq FROM sqlite_sequence
            WHERE name = 'food_batches'
        """).fetchone()

        connection.execute("""
        CREATE TABLE food_batches_new (
            batch_id INTEGER PRIMARY KEY AUTOINCREMENT,
            item_name TEXT NOT NULL,
            category TEXT NOT NULL,
            weight_kg REAL NOT NULL,
            hours_to_expiry REAL NOT NULL,
            ambient_temp_c REAL NOT NULL,
            status TEXT NOT NULL
        )
        """)

        connection.execute("""
        INSERT INTO food_batches_new
        SELECT batch_id, item_name, category, weight_kg,
               CAST(hours_to_expiry AS REAL),
               ambient_temp_c, status
        FROM food_batches
        """)

        connection.execute("DROP TABLE food_batches")

        connection.execute("""
        ALTER TABLE food_batches_new
        RENAME TO food_batches
        """)

        if old_sequence:
            current_sequence = connection.execute("""
                SELECT seq FROM sqlite_sequence
                WHERE name = 'food_batches'
            """).fetchone()

            if current_sequence:
                connection.execute("""
                    UPDATE sqlite_sequence
                    SET seq = MAX(seq, ?)
                    WHERE name = 'food_batches'
                """, (old_sequence[0],))
            else:
                connection.execute("""
                    INSERT INTO sqlite_sequence (name, seq)
                    VALUES ('food_batches', ?)
                """, (old_sequence[0],))

    print("Column changed to REAL successfully!")

finally:
    connection.close()
