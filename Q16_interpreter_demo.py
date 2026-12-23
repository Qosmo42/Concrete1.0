# Q16: Demonstrate that VS Code is using the selected virtual environment.

import sys

print("Q16 interpreter demonstration")
print(f"Python executable : {sys.executable}")
print(f"Python version    : {sys.version.split()[0]}")
print("If the path contains '.venv', VS Code is using the project virtual environment.")
