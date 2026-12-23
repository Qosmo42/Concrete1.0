# Q5: Create employees.csv and perform display, search, salary analysis.

import csv
import sys
from pathlib import Path

FILE_NAME = Path(__file__).resolve().parent / "employees.csv"

employee_records = [
    ["Employee_ID", "Name", "Department", "Salary"],
    ["E1001", "Aditi Rao", "IT", 52000],
    ["E1002", "Vikram Shah", "Sales", 34000],
    ["E1003", "Neha Bose", "HR", 31000],
    ["E1004", "Manav Jain", "Finance", 48000],
    ["E1005", "Priya Menon", "IT", 67000],
    ["E1006", "Dev Khanna", "Sales", 28500],
    ["E1007", "Tara Ghosh", "Finance", 39000],
    ["E1008", "Omkar Patil", "HR", 30000],
    ["E1009", "Leela Roy", "IT", 75000],
    ["E1010", "Rehan Ali", "Sales", 36500],
]

# Create the employees CSV file
with open(FILE_NAME, "w", newline="", encoding="utf-8") as csv_file:
    writer = csv.writer(csv_file)
    writer.writerows(employee_records)

print(f"Created {FILE_NAME.name} with {len(employee_records) - 1} employee records.\n")

employees = []
with open(FILE_NAME, "r", newline="", encoding="utf-8") as csv_file:
    reader = csv.DictReader(csv_file)
    for employee in reader:
        employee["Salary"] = float(employee["Salary"])
        employees.append(employee)

print("All employees:")
print("-" * 60)
print(f"{'Employee_ID':<14}{'Name':<16}{'Department':<12}{'Salary'}")
for employee in employees:
    print(
        f"{employee['Employee_ID']:<14}{employee['Name']:<16}"
        f"{employee['Department']:<12}{employee['Salary']:.0f}"
    )

# Search for an employee by Employee_ID
if len(sys.argv) > 1:
    search_id = sys.argv[1].strip()
else:
    search_id = input("\nEnter Employee_ID to search: ").strip()

print(f"\nSearch result for {search_id}:")
print("-" * 40)
matched = [employee for employee in employees if employee["Employee_ID"].upper() == search_id.upper()]
if matched:
    employee = matched[0]
    print(f"Employee ID : {employee['Employee_ID']}")
    print(f"Name        : {employee['Name']}")
    print(f"Department  : {employee['Department']}")
    print(f"Salary      : Rs {employee['Salary']:.2f}")
else:
    print("Employee not found.")

print("\nEmployees earning more than Rs 30,000:")
print("-" * 60)
print(f"{'Employee_ID':<14}{'Name':<16}{'Department':<12}{'Salary'}")
for employee in employees:
    if employee["Salary"] > 30000:
        print(
            f"{employee['Employee_ID']:<14}{employee['Name']:<16}"
            f"{employee['Department']:<12}{employee['Salary']:.0f}"
        )

salaries = [employee["Salary"] for employee in employees]
average_salary = sum(salaries) / len(salaries)
highest_paid = max(employees, key=lambda item: item["Salary"])

print("\nSalary summary:")
print("-" * 40)
print(f"Average salary         : Rs {average_salary:.2f}")
print(
    f"Highest-paid employee  : {highest_paid['Name']} "
    f"({highest_paid['Employee_ID']}) - Rs {highest_paid['Salary']:.2f}"
)
