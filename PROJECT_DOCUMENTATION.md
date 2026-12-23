# Integrated Practical Projects Documentation

## Overview

Part E contains four small management and analysis applications. Each program uses Python's built-in `csv` and `json` modules. Interactive menus are the default. A `--demo` flag is available for Q22, Q23 and Q24 so the required operations can be shown in one run.

## Q22. Student Management System

**File:** `Q22_student_management.py`  
**Data files:** `students.csv`, `students_from_csv.json`

The application stores student records in CSV format and keeps a JSON copy of the same records. After every add, update or delete operation, both files are rewritten so they stay consistent.

Supported operations:

1. Add a student
2. Display all students
3. Search a student by `Student_ID`
4. Update Name, Age, Course or Marks
5. Delete a student by `Student_ID`

Run:

```powershell
python Q22_student_management.py
python Q22_student_management.py --demo
```

## Q23. Employee Management System

**File:** `Q23_employee_management.py`  
**Data file:** `employees.json`

Employee records are stored as a JSON array. The program supports:

1. Employee registration
2. Display of all employees
3. Search by `Employee_ID`
4. Salary updates
5. Department-wise reports with headcount, total salary and average salary

Run:

```powershell
python Q23_employee_management.py
python Q23_employee_management.py --demo
```

## Q24. E-commerce Inventory Management

**Files:** `Q24_inventory_management.py`  
**Data files:** `products.csv`, `products.json`, `inventory_report.json`

Product records are read from CSV and mirrored into JSON. The program then:

- Displays the full inventory
- Calculates total inventory value as `Price × Stock` for every product
- Identifies low-stock products with stock of 10 or fewer units
- Writes a product report to `inventory_report.json`

Run:

```powershell
python Q24_inventory_management.py
python Q24_inventory_management.py --demo
```

## Q25. Sales Data Analysis

**File:** `Q25_sales_analysis.py`  
**Data files:** `sales.csv`, `sales_analysis.json`

The program reads each sales transaction, calculates line revenue as `Quantity × Unit_Price`, and adds those values to obtain total revenue. Products are ranked by quantity sold. The top three products and the full product summary are exported to JSON.

Run:

```powershell
python Q25_sales_analysis.py
```

## Design notes

- CSV files are read and written with `csv.DictReader` and `csv.DictWriter`.
- JSON files are read and written with `json.load` and `json.dump`.
- Record IDs are treated as unique keys for search, update and delete.
- Sample data files are included so every program can be executed immediately.
