# Q7: Create student.json and display the stored student information.

import json
from pathlib import Path

FILE_NAME = Path(__file__).resolve().parent / "student.json"

student = {
    "Name": "Aarav Sharma",
    "ID": "S1001",
    "Age": 19,
    "Course": "Python",
    "Skills": ["Python", "CSV", "JSON", "Problem Solving"],
    "Address": {
        "Street": "12 Lake Road",
        "City": "Kolkata",
        "State": "West Bengal",
        "Postal_Code": "700001",
    },
}

# Write the student dictionary to a JSON file
with open(FILE_NAME, "w", encoding="utf-8") as json_file:
    json.dump(student, json_file, indent=2)

print(f"Created {FILE_NAME.name}.\n")

# Read the JSON file and display the information
with open(FILE_NAME, "r", encoding="utf-8") as json_file:
    loaded_student = json.load(json_file)

print("Student information:")
print("-" * 40)
print(f"Name   : {loaded_student['Name']}")
print(f"ID     : {loaded_student['ID']}")
print(f"Age    : {loaded_student['Age']}")
print(f"Course : {loaded_student['Course']}")
print(f"Skills : {', '.join(loaded_student['Skills'])}")
print("Address:")
print(f"  Street      : {loaded_student['Address']['Street']}")
print(f"  City        : {loaded_student['Address']['City']}")
print(f"  State       : {loaded_student['Address']['State']}")
print(f"  Postal Code : {loaded_student['Address']['Postal_Code']}")
