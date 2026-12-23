# Q11: Create a nested JSON file for college details and display
# students belonging to a particular department.

import json
import sys
from pathlib import Path

FILE_NAME = Path(__file__).resolve().parent / "college.json"

college = {
    "College": "Northfield College",
    "City": "Kolkata",
    "Departments": [
        {
            "Name": "Computer Science",
            "Teachers": ["Dr. S. Banerjee", "Prof. M. Dutta"],
            "Students": [
                {"ID": "CS101", "Name": "Ira Sen", "Year": 1},
                {"ID": "CS202", "Name": "Neil Bose", "Year": 2},
                {"ID": "CS303", "Name": "Anika Roy", "Year": 3},
            ],
        },
        {
            "Name": "Commerce",
            "Teachers": ["Prof. R. Das"],
            "Students": [
                {"ID": "CM101", "Name": "Mira Paul", "Year": 1},
                {"ID": "CM203", "Name": "Soham Roy", "Year": 3},
            ],
        },
        {
            "Name": "Physics",
            "Teachers": ["Dr. A. Ghosh"],
            "Students": [
                {"ID": "PH102", "Name": "Tuhin Sen", "Year": 1},
                {"ID": "PH201", "Name": "Rhea Dey", "Year": 2},
            ],
        },
    ],
}

# Create the nested JSON file
with open(FILE_NAME, "w", encoding="utf-8") as json_file:
    json.dump(college, json_file, indent=2)

print(f"Created nested JSON file {FILE_NAME.name}.\n")

with open(FILE_NAME, "r", encoding="utf-8") as json_file:
    loaded_college = json.load(json_file)

print(f"College: {loaded_college['College']}")
print("Departments:")
for department in loaded_college["Departments"]:
    print(f"  - {department['Name']}")

if len(sys.argv) > 1:
    search_department = sys.argv[1].strip()
else:
    search_department = input("\nEnter department name: ").strip()

matched_department = None
for department in loaded_college["Departments"]:
    if department["Name"].lower() == search_department.lower():
        matched_department = department
        break

if matched_department is None:
    print(f"\nDepartment '{search_department}' was not found.")
else:
    print(f"\nStudents in {matched_department['Name']}:")
    print("-" * 40)
    print(f"{'ID':<10}{'Name':<16}{'Year'}")
    for student in matched_department["Students"]:
        print(f"{student['ID']:<10}{student['Name']:<16}{student['Year']}")
    print("\nTeachers:")
    for teacher in matched_department["Teachers"]:
        print(f"  - {teacher}")
