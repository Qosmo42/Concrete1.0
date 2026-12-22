'''
Endpoint: GET /books
Response: 200 OK, application/json
Root type: array of Book objects

Book object:
- id: integer, required, unique identifier
- title: string, required, title of the book
- author: string, required, full name of the author
- publicationYear: integer, required, four-digit year (YYYY)

No fields are nullable. There are no nested objects.

Error response: 404 Not Found, application/json (any unknown route)
Root type: object
- error: string, required, error message
'''

import os
import sqlite3

import requests
from dotenv import load_dotenv

load_dotenv()  # searches current/parent dirs; override=False by default

API_URL = os.getenv("API_URL")


response = requests.get(API_URL, params={}, timeout=10)

print(response.status_code)

data = response.json()
print(data)

DB_URL = os.getenv("DB_URL")
with sqlite3.connect(DB_URL) as conn:
    conn.execute("""
        CREATE TABLE IF NOT EXISTS books (
            id INTEGER PRIMARY KEY,
            title TEXT NOT NULL,
            author TEXT NOT NULL,
            publication_year INTEGER NOT NULL
        )
    """)
    conn.executemany(
        """
        INSERT OR REPLACE INTO books (id, title, author, publication_year)
        VALUES (:id, :title, :author, :publicationYear)
        """,
        data,
    )

rows = conn.execute(
    "SELECT id, title, author, publication_year FROM books ORDER BY id"
)
print(f"{'ID':<4} {'Title':<30} {'Author':<20} {'Year'}")
print("-" * 61)
for book_id, title, author, year in rows:
    print(f"{book_id:<4} {title:<30} {author:<20} {year}")
