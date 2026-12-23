# Python Programming Practical Lab Assignment

This folder contains the completed practical assignment for CSV handling, JSON handling, virtual environments, pip package management and four integrated projects.

## How to run

Open this folder in Visual Studio Code and use the integrated terminal.

```powershell
python Q01_create_display_students.py
python Q02_search_student.py S1003
python Q03_marks_analysis.py
python Q04_insert_students.py
python Q05_employees.py E1002
python Q06_update_delete_students.py
python Q07_student_json.py
python Q08_employees_json_dumps.py
python Q09_products_json.py
python Q10_product_crud.py
python Q11_college_department.py "Computer Science"
python Q12_csv_to_json.py
python Q22_student_management.py
python Q23_employee_management.py
python Q24_inventory_management.py
python Q25_sales_analysis.py
```

Q06, Q10, Q22, Q23 and Q24 are menu-driven. Use `--demo` with Q06, Q10, Q22, Q23 and Q24 to run a complete demonstration without typing menu choices.

## File map

| Question | File |
| --- | --- |
| Q1 | `Q01_create_display_students.py` |
| Q2 | `Q02_search_student.py` |
| Q3 | `Q03_marks_analysis.py` |
| Q4 | `Q04_insert_students.py` |
| Q5 | `Q05_employees.py` |
| Q6 | `Q06_update_delete_students.py` |
| Q7 | `Q07_student_json.py` |
| Q8 | `Q08_employees_json_dumps.py` |
| Q9 | `Q09_products_json.py` |
| Q10 | `Q10_product_crud.py` |
| Q11 | `Q11_college_department.py` |
| Q12 | `Q12_csv_to_json.py` |
| Q13-Q16 | Commands in `VIRTUAL_ENV_AND_PIP.md` |
| Q17-Q21 | Commands in `VIRTUAL_ENV_AND_PIP.md` |
| Q22 | `Q22_student_management.py` |
| Q23 | `Q23_employee_management.py` |
| Q24 | `Q24_inventory_management.py` |
| Q25 | `Q25_sales_analysis.py` |

## Data files

- `students.csv` – student records
- `employees.csv` – employee records
- `products.csv` – inventory records
- `sales.csv` – sales transactions
- `student.json` – one student with skills and address
- `products.json` – product catalogue
- `college.json` – nested college, department, teacher and student data
- `employees.json` – employee records for the JSON management system
- `students_from_csv.json` – CSV to JSON conversion output
- `inventory_report.json` – inventory report
- `sales_analysis.json` – sales analysis export

## Virtual environment

```powershell
py -m venv .venv
.\.venv\Scripts\Activate.ps1
python -m pip install -r requirements.txt
```

In VS Code, open the Command Palette, run **Python: Select Interpreter**, and choose `.venv\Scripts\python.exe`.

## Screenshots

Execution screenshots for Q1-Q25 are stored in the `screenshots` folder.

## Integrated project documentation

See `PROJECT_DOCUMENTATION.md`.
