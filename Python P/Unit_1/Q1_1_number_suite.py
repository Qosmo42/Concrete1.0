# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 1
# Question: 1.1 - Menu-Driven Number Theory & Pattern Suite


def get_int(msg, min_val=1):
    """Read an integer with type casting and validation."""
    while True:
        try:
            n = int(input(msg))
        except ValueError:
            print("Invalid input! Please enter an integer.")
            continue
        if n < min_val:
            print(f"Please enter a number >= {min_val}.")
            continue
        return n


def prime_factors(n):
    factors, d = [], 2
    while d * d <= n:
        while n % d == 0:
            factors.append(d)
            n //= d
        d += 1
    if n > 1:
        factors.append(n)
    return factors


while True:
    print("\n----- MENU -----")
    print("1. Prime factors & prime check")
    print("2. Armstrong & Palindrome check")
    print("3. GCD / LCM")
    print("4. Numeric pyramid pattern")
    print("5. (Reserved for future option)")
    print("6. Exit")
    choice = input("Enter choice (1-6): ").strip()

    if choice not in ("1", "2", "3", "4", "5", "6"):
        print("Invalid choice! Try again.")
        continue

    if choice == "1":
        n = get_int("Enter a number (>= 2): ", 2)
        f = prime_factors(n)
        print("Prime factors:", f)
        print(n, "is a prime number." if len(f) == 1 else "is NOT a prime number.")
    elif choice == "2":
        n = get_int("Enter a number: ", 0)
        s = str(n)
        total = sum(int(ch) ** len(s) for ch in s)
        print(n, "is an Armstrong number." if total == n else "is NOT an Armstrong number.")
        print(n, "is a Palindrome." if s == s[::-1] else "is NOT a Palindrome.")
    elif choice == "3":
        a = get_int("Enter first number: ")
        b = get_int("Enter second number: ")
        x, y = a, b
        while y:
            x, y = y, x % y
        print(f"GCD = {x}, LCM = {a * b // x}")
    elif choice == "4":
        rows = get_int("Enter number of rows: ")
        for i in range(1, rows + 1):
            for _ in range(rows - i):
                print(" ", end="")
            for j in range(1, i + 1):
                print(j, end=" ")
            print()
    elif choice == "5":
        pass  # placeholder for a future option
    elif choice == "6":
        print("Goodbye!")
        break
