# Q4: Insert five new student records into students.csv
# without deleting the previous records.

import csv
from pathlib import Path

FILE_NAME = Path(__file__).resolve().parent / "students.csv"

new_students = [
    ["S1011", "Ayan Mukherjee", 19, "Python", 84],
    ["S1012", "Riya Kapoor", 20, "Data Science", 79],
    ["S1013", "Samar Paul", 18, "Web Development", 72],
    ["S1014", "Nisha Verma", 21, "Python", 91],
    ["S1015", "Adil Ahmed", 20, "Data Science", 87],
]

# Collect existing Student_IDs so the same records are not inserted twice
existing_ids = set()
with open(FILE_NAME, "r", newline="", encoding="utf-8") as csv_file:
    reader = csv.DictReader(csv_file)
    for student in reader:
        existing_ids.add(student["Student_ID"])

records_to_add = [row for row in new_students if row[0] not in existing_ids]

# Append mode keeps all previous records in the file
with open(FILE_NAME, "a", newline="", encoding="utf-8") as csv_file:
    writer = csv.writer(csv_file)
    writer.writerows(records_to_add)

print(f"Inserted {len(records_to_add)} new student record(s).")
print("Previous records were retained.\n")
print("Updated student list:")
print("-" * 70)

with open(FILE_NAME, "r", newline="", encoding="utf-8") as csv_file:
    reader = csv.DictReader(csv_file)
    print(f"{'Student_ID':<12}{'Name':<18}{'Age':<6}{'Course':<18}{'Marks'}")
    count = 0
    for student in reader:
        count += 1
        print(
            f"{student['Student_ID']:<12}{student['Name']:<18}"
            f"{student['Age']:<6}{student['Course']:<18}{student['Marks']}"
        )

print(f"\nTotal records now: {count}")
