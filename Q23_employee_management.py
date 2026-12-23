# Q23: Employee Management System using JSON.
# Includes registration, salary updates, department-wise reports and searching.

import json
import sys
from pathlib import Path

FILE_NAME = Path(__file__).resolve().parent / "employees.json"


def load_employees():
    with open(FILE_NAME, "r", encoding="utf-8") as json_file:
        return json.load(json_file)


def save_employees(employees):
    with open(FILE_NAME, "w", encoding="utf-8") as json_file:
        json.dump(employees, json_file, indent=2)


def display_employees(employees):
    if not employees:
        print("No employee records found.")
        return
    print(f"{'Employee_ID':<14}{'Name':<16}{'Department':<12}{'Salary'}")
    for employee in employees:
        print(
            f"{employee['Employee_ID']:<14}{employee['Name']:<16}"
            f"{employee['Department']:<12}{employee['Salary']}"
        )


def find_employee(employees, employee_id):
    for employee in employees:
        if employee["Employee_ID"].upper() == employee_id.upper():
            return employee
    return None


def register_employee(employee_id, name, department, salary):
    employees = load_employees()
    if find_employee(employees, employee_id):
        print(f"Employee {employee_id} already exists.")
        return
    employees.append(
        {
            "Employee_ID": employee_id,
            "Name": name,
            "Department": department,
            "Salary": float(salary),
        }
    )
    save_employees(employees)
    print(f"Registered employee {employee_id}.")


def search_employee(employee_id):
    employee = find_employee(load_employees(), employee_id)
    if employee:
        print("Employee found:")
        display_employees([employee])
    else:
        print(f"Employee {employee_id} was not found.")


def update_salary(employee_id, salary):
    employees = load_employees()
    employee = find_employee(employees, employee_id)
    if employee is None:
        print(f"Employee {employee_id} was not found.")
        return
    employee["Salary"] = float(salary)
    save_employees(employees)
    print(f"Updated salary of {employee['Name']} to Rs {employee['Salary']:.2f}.")


def department_report(department_name):
    employees = load_employees()
    matching = [
        employee
        for employee in employees
        if employee["Department"].lower() == department_name.lower()
    ]
    print(f"Department-wise report for {department_name}:")
    display_employees(matching)
    if matching:
        total_salary = sum(float(employee["Salary"]) for employee in matching)
        print(f"Headcount    : {len(matching)}")
        print(f"Total salary : Rs {total_salary:.2f}")
        print(f"Average      : Rs {total_salary / len(matching):.2f}")


def run_demo():
    print("===== Employee Management System Demo =====\n")
    print("Current employees:")
    display_employees(load_employees())

    print("\nRegistering employee E1099...")
    register_employee("E1099", "Ravi Das", "Sales", 42000)

    print("\nSearching for E1099...")
    search_employee("E1099")

    print("\nUpdating salary of E1099 to 45000...")
    update_salary("E1099", 45000)

    print("\nDepartment-wise report for Sales:")
    department_report("Sales")

    # Remove the demo employee so the original JSON file stays unchanged
    employees = [
        employee for employee in load_employees() if employee["Employee_ID"] != "E1099"
    ]
    save_employees(employees)
    print("\nDemo employee E1099 was removed after the demonstration.")


def run_menu():
    while True:
        print("\n===== Employee Management System =====")
        print("1. Register employee")
        print("2. Display all employees")
        print("3. Search employee")
        print("4. Update salary")
        print("5. Department-wise report")
        print("6. Exit")
        choice = input("Enter your choice: ").strip()

        if choice == "1":
            register_employee(
                input("Employee ID: ").strip(),
                input("Name: ").strip(),
                input("Department: ").strip(),
                input("Salary: ").strip(),
            )
        elif choice == "2":
            display_employees(load_employees())
        elif choice == "3":
            search_employee(input("Enter Employee_ID: ").strip())
        elif choice == "4":
            update_salary(
                input("Enter Employee_ID: ").strip(),
                input("Enter new salary: ").strip(),
            )
        elif choice == "5":
            department_report(input("Enter department name: ").strip())
        elif choice == "6":
            print("Exiting Employee Management System.")
            break
        else:
            print("Invalid choice.")


if __name__ == "__main__":
    if len(sys.argv) > 1 and sys.argv[1] == "--demo":
        run_demo()
    else:
        run_menu()
