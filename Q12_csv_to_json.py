# Q12: Convert student records from CSV format into JSON format.

import csv
import json
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CSV_FILE = ROOT / "students.csv"
JSON_FILE = ROOT / "students_from_csv.json"

students = []

# Read student records from the CSV file
with open(CSV_FILE, "r", newline="", encoding="utf-8") as csv_file:
    reader = csv.DictReader(csv_file)
    for student in reader:
        students.append(
            {
                "Student_ID": student["Student_ID"],
                "Name": student["Name"],
                "Age": int(student["Age"]),
                "Course": student["Course"],
                "Marks": float(student["Marks"]),
            }
        )

# Write the same records into a JSON file
with open(JSON_FILE, "w", encoding="utf-8") as json_file:
    json.dump(students, json_file, indent=2)

print(f"Converted {len(students)} student records from {CSV_FILE.name} to {JSON_FILE.name}.\n")
print("JSON preview:")
print(json.dumps(students[:3], indent=2))
print("...")
