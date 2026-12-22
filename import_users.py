import csv
import sqlite3

CSV_PATH = "users.csv"
DB_PATH = "users.db"

with open(CSV_PATH, newline="", encoding="utf-8") as file:
    users = list(csv.DictReader(file))

conn = sqlite3.connect(DB_PATH)
with conn:
    conn.execute("""
        CREATE TABLE IF NOT EXISTS users (
            id INTEGER PRIMARY KEY,
            name TEXT NOT NULL,
            email TEXT NOT NULL UNIQUE
        )
    """)
    # Emails are unique, so running the script again does not add duplicates.
    conn.executemany(
        "INSERT OR IGNORE INTO users (name, email) VALUES (:name, :email)",
        users,
    )

for user_id, name, email in conn.execute("SELECT id, name, email FROM users ORDER BY id"):
    print(user_id, name, email)

conn.close()
