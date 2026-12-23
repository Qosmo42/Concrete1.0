# Q2: Search for a student by Student_ID and display complete details.

import csv
import sys
from pathlib import Path

FILE_NAME = Path(__file__).resolve().parent / "students.csv"

# Use a command-line ID when provided; otherwise ask the user
if len(sys.argv) > 1:
    search_id = sys.argv[1].strip()
else:
    search_id = input("Enter Student_ID to search: ").strip()

found_student = None

# Read the CSV file and look for the matching Student_ID
with open(FILE_NAME, "r", newline="", encoding="utf-8") as csv_file:
    reader = csv.DictReader(csv_file)
    for student in reader:
        if student["Student_ID"].upper() == search_id.upper():
            found_student = student
            break

if found_student:
    print("\nStudent found:")
    print("-" * 40)
    print(f"Student ID : {found_student['Student_ID']}")
    print(f"Name       : {found_student['Name']}")
    print(f"Age        : {found_student['Age']}")
    print(f"Course     : {found_student['Course']}")
    print(f"Marks      : {found_student['Marks']}")
else:
    print(f"\nNo student found with Student_ID '{search_id}'.")
