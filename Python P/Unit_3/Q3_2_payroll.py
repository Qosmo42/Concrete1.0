# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 3
# Question: 3.2 - University Employee & Payroll System


class Employee:
    def __init__(self, emp_id, name, department, base_salary):
        self.emp_id = emp_id
        self.name = name
        self.department = department
        self.base_salary = base_salary

    def calculate_salary(self):
        return self.base_salary

    def display_info(self):
        return f"{self.emp_id:<6}{self.name:<12}{self.department:<12}"


class FullTimeEmployee(Employee):
    def __init__(self, emp_id, name, department, base_salary, hra_pct=20, da_pct=10, bonus=0):
        super().__init__(emp_id, name, department, base_salary)
        self.hra_pct, self.da_pct, self.bonus = hra_pct, da_pct, bonus

    def calculate_salary(self):
        return self.base_salary * (1 + (self.hra_pct + self.da_pct) / 100) + self.bonus

    def display_info(self):
        return super().display_info() + f"{'Full-Time':<11}"


class PartTimeEmployee(Employee):
    def __init__(self, emp_id, name, department, hourly_rate, hours_worked):
        super().__init__(emp_id, name, department, 0)
        self.hourly_rate, self.hours_worked = hourly_rate, hours_worked

    def calculate_salary(self):
        return self.hourly_rate * self.hours_worked

    def display_info(self):
        return super().display_info() + f"{'Part-Time':<11}"


class Intern(Employee):
    def __init__(self, emp_id, name, department, stipend, attendance_pct):
        super().__init__(emp_id, name, department, stipend)
        self.attendance_pct = attendance_pct

    def calculate_salary(self):
        return self.base_salary * self.attendance_pct / 100

    def display_info(self):
        return super().display_info() + f"{'Intern':<11}"


staff = [
    FullTimeEmployee("E101", "Rahul", "CSE", 50000, bonus=5000),
    FullTimeEmployee("E102", "Priya", "Maths", 60000, hra_pct=25, da_pct=12, bonus=8000),
    PartTimeEmployee("E201", "Amit", "Physics", 500, 80),
    PartTimeEmployee("E202", "Sneha", "CSE", 650, 65),
    Intern("E301", "Karan", "CSE", 10000, 90),
    Intern("E302", "Neha", "Library", 8000, 75),
]

print("========== MONTHLY PAYROLL REPORT ==========")
print(f"{'ID':<6}{'Name':<12}{'Dept':<12}{'Type':<11}{'Salary':>10}")
print("-" * 51)
total = 0
for emp in staff:                         # polymorphism
    sal = emp.calculate_salary()
    total += sal
    print(emp.display_info() + f"{sal:>10.2f}")
print("-" * 51)
print(f"{'TOTAL EXPENDITURE':<41}{total:>10.2f}")
