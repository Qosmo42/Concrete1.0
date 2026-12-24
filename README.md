# Employee KPI & Bonus Payroll System
## Read Before Using
This program is built for MSMEs, which often face 2 problems:
High turnover rate and low work motivation. These problems are largely caused by Effort-Reward Imbalance.
Sometimes, there's reward for high achiever in owners mind, but because it is not known by the employees,
the employees assume that there's no reward in putting much effort, and just doing the bare minimum. 

Thus, this code is built as a baseline to help owners create their own KPI to Bonus system.
By having clear achievement to reward system, owner have justification to reward or not reward employees,
while employees have justification to increase their effort and achieve more.

## Bonus Calculation
Bonus system in this code: Employee will receive bonus based on their KPI achievement, whereas:
KPI Score        | Bonus Rewarded
| --- | --- |
120%+            | 1.5x Base Salary
110% - 119%      | 1.2x Base Salary
100% - 109%      | 1.0x Base Salary
90% - 99%        | 0.75x Base Salary
80% - 89%        | 0.5x Base Salary
< 80%            | No Bonus

Owners should change bonus calculation to their own system

## Program Menus
### Menu 1
Show employee data (all or specific), base salary, their KPI achievement, and KPI achievement ranking.

### Menu 2
Add new employee data -- please be aware of typos for employee ID, because employee ID **CAN NOT** be updated.

### Menu 3
Update employee data -- you can edit employee Name, Role, Base Salary, and KPI Achievement.
You **CAN NOT** edit employee ID, bonus, or total payroll.

### Menu 4
Delete employee data -- please be aware that you will be deleting an employee entire data,
not just the details (name, role, base salary, kpi score). For details, update employee data instead.

### Menu 5
See total expense for this period so owners can prepare funds for this period's bonus.

### Menu 6
Stop the program.

## How To Run
1. Make sure you have Python 3 installed.
2. Open your terminal in this project folder.
3. Run:
   `python 20261222_IbrahimKhalil_CapstoneProject1.py`

## Concept(s) Used
- Nested dictionaries (`employees`)
- Regular `def` functions for CRUD and calculations
- `while` and `for` loops
- `if / elif / else` conditional logic
- Tuple sorting for the KPI leaderboard
- Input validation (`.isdigit()`, `.strip()`, `.title()`)
