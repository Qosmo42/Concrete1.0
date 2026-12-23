# Q1: Create students.csv with at least 10 records and display all records.

import csv
from pathlib import Path

FILE_NAME = Path(__file__).resolve().parent / "students.csv"

# Header and sample student records
student_records = [
    ["Student_ID", "Name", "Age", "Course", "Marks"],
    ["S1001", "Aarav Sharma", 19, "Python", 86],
    ["S1002", "Diya Patel", 20, "Data Science", 74],
    ["S1003", "Arjun Mehta", 18, "Python", 92],
    ["S1004", "Ananya Iyer", 21, "Web Development", 68],
    ["S1005", "Kabir Singh", 20, "Data Science", 81],
    ["S1006", "Meera Nair", 19, "Python", 77],
    ["S1007", "Rohan Das", 22, "Web Development", 59],
    ["S1008", "Isha Gupta", 18, "Data Science", 95],
    ["S1009", "Vihaan Roy", 21, "Python", 73],
    ["S1010", "Sana Khan", 20, "Web Development", 88],
]

# Create the CSV file and write all student records
with open(FILE_NAME, "w", newline="", encoding="utf-8") as csv_file:
    writer = csv.writer(csv_file)
    writer.writerows(student_records)

print(f"Created {FILE_NAME.name} with {len(student_records) - 1} student records.\n")
print("All student records:")
print("-" * 70)

# Read the CSV file and display every record
with open(FILE_NAME, "r", newline="", encoding="utf-8") as csv_file:
    reader = csv.DictReader(csv_file)
    print(f"{'Student_ID':<12}{'Name':<18}{'Age':<6}{'Course':<18}{'Marks'}")
    for student in reader:
        print(
            f"{student['Student_ID']:<12}{student['Name']:<18}"
            f"{student['Age']:<6}{student['Course']:<18}{student['Marks']}"
        )
