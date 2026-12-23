# Q8: Create a Python dictionary of five employee records and convert it
# into a JSON-formatted string using json.dumps().

import json

employees = {
    "E2001": {"Name": "Ishita Roy", "Department": "IT", "Salary": 55000},
    "E2002": {"Name": "Kunal Das", "Department": "Sales", "Salary": 38000},
    "E2003": {"Name": "Maya Sen", "Department": "HR", "Salary": 42000},
    "E2004": {"Name": "Arif Khan", "Department": "Finance", "Salary": 61000},
    "E2005": {"Name": "Tina Paul", "Department": "IT", "Salary": 58000},
}

# Convert the dictionary into a formatted JSON string
json_string = json.dumps(employees, indent=2)

print("Python dictionary:")
print(employees)
print("\nJSON-formatted string from json.dumps():")
print(json_string)
print(f"\nType of json_string: {type(json_string).__name__}")
