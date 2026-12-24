#Capstone Project - Ibrahim Khalil - JCDSAH 028
employees = {
    "EMP001": {
        "name": "Nuruddin",
        "role": "Supervisor",
        "base_salary": 5000000,
        "kpi_score": 105
    },
    "EMP002": {
        "name": "Era",
        "role": "Sales",
        "base_salary": 3500000,
        "kpi_score": 85
    },
    "EMP003": {
        "name": "Nurhasanah",
        "role": "Sales",
        "base_salary": 3800000,
        "kpi_score": 72
    }
}

#Calculate Function
def calculate_payroll(base_salary, kpi_score):
    if kpi_score >= 120:
        bonus_rate = 1.50
    elif kpi_score >= 110:
        bonus_rate = 1.20
    elif kpi_score >= 100:
        bonus_rate = 1.00
    elif kpi_score >= 90:
        bonus_rate = 0.75
    elif kpi_score >= 80:
        bonus_rate = 0.50
    else:
        bonus_rate = 0.00

    bonus_amount = int(base_salary * bonus_rate)
    total_salary = base_salary + bonus_amount
    return bonus_amount, total_salary

#Positive int input
def input_positive_int(prompt):
    while True:
        val = input(prompt).strip()
        if val.isdigit():
            return int(val)
        else:
            print("Invalid input! Please enter numbers only.")

#Print employee data
def print_employees_row(emp_id, details):
    bonus, total = calculate_payroll(details["base_salary"], details["kpi_score"])
    print(f"{emp_id:<8} | {details['name']:<15} | {details['role']:<15} | "
          f"Rp {details['base_salary']:>10,} | {details['kpi_score']:>4}% | "
          f"Rp {bonus:>10,} | Rp {total:>10,}")

#Menu 1
def read_employees():
    while True:
        print('''\n--- EMPLOYEE & PAYROLL DATA ---
        1. Display All Employees
        2. Search Employee by Employee ID
        3. Employee KPI Leaderboard
        4. Back to Main Menu
        ''')
        choice = input("Choose Menu(1 - 4): ").strip()

        if choice == "1":
            if len(employees) == 0:
                print("Data does not exist.")
            else:
                print("\nID       | Name            | Role            | Base Salary   | KPI   | Bonus         | Total Payroll")
                print("-" * 105)
                for emp_id, details in employees.items():
                    print_employees_row(emp_id, details)
        elif choice == "2":
            if len(employees) == 0:
                print("Data does not exist.")
            else:
                search_id = input("Enter Employee ID: ").upper().strip()
                if search_id in employees:
                    print("\nID       | Name            | Role            | Base Salary   | KPI   | Bonus         | Total Payroll")
                    print("-" * 105)
                    print_employees_row(search_id, employees[search_id])
                else:
                    print("Data does not exist.")
        elif choice == "3":
            if len(employees) == 0:
                print("Data does not exist.")
            else:
                ranking_list = []
                for emp_id, details in employees.items():
                    ranking_list.append((details["kpi_score"], emp_id))
                ranking_list.sort(reverse=True)

                print("\n=== EMPLOYEE KPI LEADERBOARD ===")
                rank = 1
                for kpi, emp_id in ranking_list:
                    details = employees[emp_id]
                    bonus, _ = calculate_payroll(details["base_salary"], kpi)
                    print(f"{rank:<10} | {details['name']:<20} ({emp_id:<7}) - KPI: {kpi:<5}% | Bonus Earned: Rp {bonus:,}")
                    rank += 1
        elif choice == "4":
            break
        else:
            print("The option you entered is not valid.")

#Menu 2
def add_employee():
    while True:
        print('''\n--- ADD NEW EMPLOYEE ---
        1. Add Employee Data
        2. Back to Main Menu
        ''')
        choice = input("Choose Menu(1-2): ").strip()

        if choice == "1":
            new_id = input("Enter new Employee ID (e.g., EMP020): ").upper().strip()
            if new_id in employees:
                print("Data already exists.")
            else:
                name = input("Enter Name: ").strip().title()
                role = input("Enter Role: ").strip().title()
                base_salary = input_positive_int("Enter Monthly Base Salary (Rp): ")
                kpi_score = input_positive_int("Enter KPI Score (%): ")

                save_confirm = input("Save Data? (y/n): ").upper().strip()
                if save_confirm == "Y":
                    employees[new_id] = {
                        "name" : name,
                        "role" : role,
                        "base_salary" : base_salary,
                        "kpi_score" : kpi_score
                    }
                    print("Data successfully saved.")
                else:
                    print("Data not saved.")
        elif choice == "2":
            break
        else:
            print("The menu you entered is not valid.")

#Menu 3
def update_employee():
    while True:
        print('''\n--- UPDATE EMPLOYEE DATA ---
        1. Edit Employee Data
        2. Back to Main Menu
        ''')
        choice = input("Choose Menu(1-2): ").strip()

        if choice == "1":
            print("\nID       | Name            | Role            | Base Salary   | KPI   | Bonus         | Total Payroll")
            print("-" * 105)
            for emp_id, details in employees.items():
                print_employees_row(emp_id, details)
            emp_id = input("Enter Employee ID you want to update: ").upper().strip()
            if emp_id not in employees:
                print("Employee ID does not exist.")
            else:
                print("\nCurrent Data:")
                print_employees_row(emp_id, employees[emp_id])
                cont = input("Continue update? (y/n): ").upper().strip()
                if cont == "Y":
                    print('''
                    Select field to update:
                    1. Name
                    2. Role
                    3. Base Salary
                    4. KPI Score
                    ''')
                    field_choice = input("Choose field (1-4): ").strip()

                    field_map = {"1" : "name", "2" : "role", "3" : "base_salary", "4" : "kpi_score"}
                    if field_choice in field_map:
                        selected_field = field_map[field_choice]
                        if selected_field in ["base_salary", "kpi_score"]:
                            new_val = input_positive_int(f"Enter new value for {selected_field}: ")
                        elif selected_field in ["name", "role"]:
                            new_val = input(f"Enter new value for {selected_field}: ").strip().title()

                        confirm = input("Update this employee data? (y/n): ").upper().strip()
                        if confirm == "Y":
                            employees[emp_id][selected_field] = new_val
                            print("\nID       | Name            | Role           | Base Salary   | KPI   | Bonus         | Total Payroll")
                            print("-" * 105)
                            for emp_id, details in employees.items():
                                print_employees_row(emp_id, details)
                            print("Data successfully updated.")
                        else:
                            print("Update canceled.")
                    else:
                        print("Invalid field selection")
        elif choice == "2":
            break
        else:
            print("The menu you entered is not valid.")

#Menu 4
def delete_employee():
    while True:
        print('''\n--- DELETE EMPLOYEE DATA ---
        1. Delete Employee Data
        2. Back to Main Menu
        ''')
        choice = input("Choose Menu(1-2): ").strip()

        if choice == "1":
            print("\nID       | Name            | Role            | Base Salary   | KPI   | Bonus         | Total Payroll")
            print("-" * 105)
            for emp_id, details in employees.items():
                print_employees_row(emp_id, details)
            emp_id = input("Enter Employee ID you want to delete: ").upper().strip()
            if emp_id not in employees:
                print("Employee ID does not exist.")
            else:
                print_employees_row(emp_id, employees[emp_id])
                confirm = input("Delete this employee data? (y/n): ").upper().strip()
                if confirm == "Y":
                    employees.pop(emp_id)
                    print("\nID       | Name            | Role           | Base Salary   | KPI   | Bonus         | Total Payroll")
                    print("-" * 105)
                    for emp_id, details in employees.items():
                        print_employees_row(emp_id, details)
                    print("Data successfully deleted.")
                else:
                    print("Deletion canceled.")
        elif choice == "2":
            break
        else:
            print("The menu you entered is not valid.")

#Menu 5
def total_payroll():
    total_base = 0
    total_bonus = 0
    total_expense = 0

    for emp_id, details in employees.items():
        bonus, total = calculate_payroll(details["base_salary"], details["kpi_score"])
        total_base += details["base_salary"]
        total_bonus += bonus
        total_expense += total
    print("\nTotal Base Salary       | Total Bonus             | Total Expense")
    print(f"Rp {total_base:<21,}| Rp {total_bonus:<21,}| Rp {total_expense:,}")
    print("-" * 105)


#Main menu
def main_menu():
    while True:
        print('''
        \n==========================================
       UMKM EMPLOYEE KPI & BONUS PAYROLL SYSTEM
        ==========================================
        1. Read Employee & Payroll Data
        2. Add New Employee
        3. Update Employee Data
        4. Delete Employee Data
        5. Total Expense This Period
        6. Exit Program
        ''') 
        choice = input("Choose Menu(1-6): ").strip()

        if choice == "1":
            read_employees()
        elif choice == "2":
            add_employee()
        elif choice == "3":
            update_employee()
        elif choice == "4":
            delete_employee()
        elif choice == "5":
            if len(employees) == 0:
                print("Data does not exist.")
            else:
                total_payroll()
                
        elif choice == "6":
            break
        else:
            print("The menu you entered is not valid.")

main_menu()
