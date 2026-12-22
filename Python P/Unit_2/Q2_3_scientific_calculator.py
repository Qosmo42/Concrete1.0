# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 2
# Question: 2.3 - Fault-Tolerant Scientific Calculator & Logger
import math


class NegativeSqrtError(Exception):
    """Raised when sqrt() is requested for a negative number."""


history = []
attempts = 0

BINARY = {"add": "+", "sub": "-", "mul": "*", "div": "/", "pow": "^"}
UNARY = ("sqrt", "log", "sin", "cos", "tan")


def calculate(op, a, b=None):
    if op == "add": return a + b
    if op == "sub": return a - b
    if op == "mul": return a * b
    if op == "div": return a / b                 # may raise ZeroDivisionError
    if op == "pow": return math.pow(a, b)        # may raise OverflowError/ValueError
    if op == "sqrt":
        if a < 0:
            raise NegativeSqrtError("Cannot take square root of a negative number.")
        return math.sqrt(a)
    if op == "log": return math.log10(a)         # ValueError if a <= 0
    if op == "sin": return math.sin(math.radians(a))
    if op == "cos": return math.cos(math.radians(a))
    if op == "tan": return math.tan(math.radians(a))
    raise ValueError("Unknown operation.")


print("Operations: add sub mul div pow sqrt log sin cos tan (angles in degrees)")
print("Type 'history' to view history, 'quit' to exit.")

while True:
    op = input("\nOperation: ").strip().lower()
    if op == "quit":
        break
    if op == "history":
        for h in history:
            print(h)
        if not history:
            print("No history yet.")
        continue
    attempts += 1
    result = None
    try:
        if op not in BINARY and op not in UNARY:
            raise ValueError("Unknown operation.")
        a = float(input("Enter number: "))
        b = float(input("Enter second number: ")) if op in BINARY else None
        result = round(calculate(op, a, b), 10)
    except ValueError as e:
        print("ValueError:", e)
    except ZeroDivisionError:
        print("ZeroDivisionError: Division by zero is not allowed.")
    except OverflowError:
        print("OverflowError: Result is too large.")
    except NegativeSqrtError as e:
        print("NegativeSqrtError:", e)
    else:
        history.append(f"{op}({a}{'' if b is None else ', ' + str(b)}) = {result}")
        print("Result:", result)
    finally:
        print(f"[AUDIT] attempts={attempts}, successful={len(history)}, failed={attempts - len(history)}")
