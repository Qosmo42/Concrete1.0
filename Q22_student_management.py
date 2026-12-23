# Q22: Student Management System using CSV and JSON.
# Supports add, display, search, update and delete operations.

import csv
import json
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
CSV_FILE = ROOT / "students.csv"
JSON_FILE = ROOT / "students_from_csv.json"
FIELD_NAMES = ["Student_ID", "Name", "Age", "Course", "Marks"]


def load_students():
    """Load students from CSV. JSON is kept in sync after every change."""
    with open(CSV_FILE, "r", newline="", encoding="utf-8") as csv_file:
        return list(csv.DictReader(csv_file))


def save_students(students):
    """Save the same student records to both CSV and JSON files."""
    with open(CSV_FILE, "w", newline="", encoding="utf-8") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=FIELD_NAMES)
        writer.writeheader()
        writer.writerows(students)

    json_records = []
    for student in students:
        json_records.append(
            {
                "Student_ID": student["Student_ID"],
                "Name": student["Name"],
                "Age": int(student["Age"]),
                "Course": student["Course"],
                "Marks": float(student["Marks"]),
            }
        )
    with open(JSON_FILE, "w", encoding="utf-8") as json_file:
        json.dump(json_records, json_file, indent=2)


def display_students(students):
    if not students:
        print("No student records found.")
        return
    print(f"{'Student_ID':<12}{'Name':<18}{'Age':<6}{'Course':<18}{'Marks'}")
    for student in students:
        print(
            f"{student['Student_ID']:<12}{student['Name']:<18}"
            f"{student['Age']:<6}{student['Course']:<18}{student['Marks']}"
        )


def find_student(students, student_id):
    for student in students:
        if student["Student_ID"].upper() == student_id.upper():
            return student
    return None


def add_student(student_id, name, age, course, marks):
    students = load_students()
    if find_student(students, student_id):
        print(f"Student {student_id} already exists.")
        return
    students.append(
        {
            "Student_ID": student_id,
            "Name": name,
            "Age": str(age),
            "Course": course,
            "Marks": str(marks),
        }
    )
    save_students(students)
    print(f"Added student {student_id}. CSV and JSON files were updated.")


def search_student(student_id):
    student = find_student(load_students(), student_id)
    if student:
        print("Student found:")
        display_students([student])
    else:
        print(f"Student {student_id} was not found.")


def update_student(student_id, field, value):
    students = load_students()
    student = find_student(students, student_id)
    if student is None:
        print(f"Student {student_id} was not found.")
        return
    student[field] = value
    save_students(students)
    print(f"Updated {field} of student {student_id}.")


def delete_student(student_id):
    students = load_students()
    remaining = [
        student for student in students if student["Student_ID"].upper() != student_id.upper()
    ]
    if len(remaining) == len(students):
        print(f"Student {student_id} was not found.")
        return
    save_students(remaining)
    print(f"Deleted student {student_id}.")


def run_demo():
    print("===== Student Management System Demo =====\n")
    print("Current students:")
    display_students(load_students())

    print("\nAdding student S1099...")
    add_student("S1099", "Asha Sen", 20, "Python", 88)

    print("\nSearching for S1099...")
    search_student("S1099")

    print("\nUpdating marks of S1099 to 92...")
    update_student("S1099", "Marks", "92")
    search_student("S1099")

    print("\nDeleting student S1099...")
    delete_student("S1099")

    print("\nStudents after demo cleanup:")
    display_students(load_students())
    print(f"\nJSON copy stored in {JSON_FILE.name}.")


def run_menu():
    while True:
        print("\n===== Student Management System =====")
        print("1. Add student")
        print("2. Display all students")
        print("3. Search student")
        print("4. Update student")
        print("5. Delete student")
        print("6. Exit")
        choice = input("Enter your choice: ").strip()

        if choice == "1":
            add_student(
                input("Student ID: ").strip(),
                input("Name: ").strip(),
                input("Age: ").strip(),
                input("Course: ").strip(),
                input("Marks: ").strip(),
            )
        elif choice == "2":
            display_students(load_students())
        elif choice == "3":
            search_student(input("Enter Student_ID: ").strip())
        elif choice == "4":
            student_id = input("Enter Student_ID: ").strip()
            print("Fields: Name, Age, Course, Marks")
            field = input("Enter field to update: ").strip()
            if field not in FIELD_NAMES[1:]:
                print("Invalid field.")
                continue
            value = input(f"Enter new value for {field}: ").strip()
            update_student(student_id, field, value)
        elif choice == "5":
            delete_student(input("Enter Student_ID to delete: ").strip())
        elif choice == "6":
            print("Exiting Student Management System.")
            break
        else:
            print("Invalid choice.")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--demo":
        run_demo()
    else:
        run_menu()
