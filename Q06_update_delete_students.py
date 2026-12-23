# Q6: Update and delete student records from a CSV file using Student_ID.

import csv
import sys
from pathlib import Path

FILE_NAME = Path(__file__).resolve().parent / "students.csv"
FIELD_NAMES = ["Student_ID", "Name", "Age", "Course", "Marks"]


def read_students():
    """Return all student records from the CSV file."""
    with open(FILE_NAME, "r", newline="", encoding="utf-8") as csv_file:
        return list(csv.DictReader(csv_file))


def write_students(students):
    """Overwrite the CSV file with the given student records."""
    with open(FILE_NAME, "w", newline="", encoding="utf-8") as csv_file:
        writer = csv.DictWriter(csv_file, fieldnames=FIELD_NAMES)
        writer.writeheader()
        writer.writerows(students)


def display_students(students):
    print(f"{'Student_ID':<12}{'Name':<18}{'Age':<6}{'Course':<18}{'Marks'}")
    for student in students:
        print(
            f"{student['Student_ID']:<12}{student['Name']:<18}"
            f"{student['Age']:<6}{student['Course']:<18}{student['Marks']}"
        )


def update_student(student_id, field, value):
    students = read_students()
    updated = False
    for student in students:
        if student["Student_ID"].upper() == student_id.upper():
            student[field] = value
            updated = True
            break
    if updated:
        write_students(students)
        print(f"Updated {field} of student {student_id} to {value}.")
    else:
        print(f"Student {student_id} was not found.")


def delete_student(student_id):
    students = read_students()
    remaining = [
        student for student in students if student["Student_ID"].upper() != student_id.upper()
    ]
    if len(remaining) == len(students):
        print(f"Student {student_id} was not found.")
        return
    write_students(remaining)
    print(f"Deleted student {student_id}.")


def run_demo():
    """Demonstrate update and delete using sample Student_IDs."""
    print("Student records before update/delete:")
    display_students(read_students())

    print("\nUpdating marks of S1003 to 96...")
    update_student("S1003", "Marks", "96")

    print("\nDeleting student S1007...")
    delete_student("S1007")

    print("\nStudent records after update/delete:")
    display_students(read_students())


def run_menu():
    while True:
        print("\n===== Update / Delete Students =====")
        print("1. Display all students")
        print("2. Update a student")
        print("3. Delete a student")
        print("4. Exit")
        choice = input("Enter your choice: ").strip()

        if choice == "1":
            display_students(read_students())
        elif choice == "2":
            student_id = input("Enter Student_ID: ").strip()
            print("Fields: Name, Age, Course, Marks")
            field = input("Enter field to update: ").strip()
            if field not in FIELD_NAMES[1:]:
                print("Invalid field.")
                continue
            value = input(f"Enter new value for {field}: ").strip()
            update_student(student_id, field, value)
        elif choice == "3":
            student_id = input("Enter Student_ID to delete: ").strip()
            delete_student(student_id)
        elif choice == "4":
            print("Exiting.")
            break
        else:
            print("Invalid choice.")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--demo":
        run_demo()
    else:
        run_menu()
