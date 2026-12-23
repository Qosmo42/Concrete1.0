# Q3: Display students who scored more than 75 marks and calculate
# average, highest and lowest marks.

import csv
from pathlib import Path

FILE_NAME = Path(__file__).resolve().parent / "students.csv"

students = []

# Read all student records from the CSV file
with open(FILE_NAME, "r", newline="", encoding="utf-8") as csv_file:
    reader = csv.DictReader(csv_file)
    for student in reader:
        student["Marks"] = float(student["Marks"])
        students.append(student)

if not students:
    print("No student records found.")
else:
    print("Students who scored more than 75 marks:")
    print("-" * 70)
    print(f"{'Student_ID':<12}{'Name':<18}{'Age':<6}{'Course':<18}{'Marks'}")

    high_scorers = [student for student in students if student["Marks"] > 75]
    for student in high_scorers:
        print(
            f"{student['Student_ID']:<12}{student['Name']:<18}"
            f"{student['Age']:<6}{student['Course']:<18}{student['Marks']:.0f}"
        )

    marks_list = [student["Marks"] for student in students]
    average_marks = sum(marks_list) / len(marks_list)
    highest_marks = max(marks_list)
    lowest_marks = min(marks_list)

    print("\nMarks summary:")
    print("-" * 40)
    print(f"Average marks : {average_marks:.2f}")
    print(f"Highest marks : {highest_marks:.0f}")
    print(f"Lowest marks  : {lowest_marks:.0f}")
