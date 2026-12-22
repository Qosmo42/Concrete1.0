# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 2
# Question: 2.2 - Functional Data Pipeline & Recursive Toolkit

operations = 0   # global counter (scope demo)


def fib(n):
    return n if n < 2 else fib(n - 1) + fib(n - 2)


def fact(n):
    return 1 if n <= 1 else n * fact(n - 1)


def list_sum(lst):
    return 0 if not lst else lst[0] + list_sum(lst[1:])


def bin_search(lst, target, lo, hi):
    if lo > hi:
        return -1
    mid = (lo + hi) // 2
    if lst[mid] == target:
        return mid
    if lst[mid] < target:
        return bin_search(lst, target, mid + 1, hi)
    return bin_search(lst, target, lo, mid - 1)


def make_bill(price, qty=1, tax=5.0, discount=0.0):
    """Default arguments; also updates the global counter."""
    global operations
    operations += 1
    local_total = price * qty                  # local variable
    local_total -= local_total * discount / 100
    return round(local_total * (1 + tax / 100), 2)


def read_numbers(msg):
    try:
        return [int(x) for x in input(msg).split()]
    except ValueError:
        print("Please enter integers only.")
        return None


while True:
    print("\n1. Recursion  2. Functions & scope  3. Lambda/Map/Filter  4. Exit")
    ch = input("Choice: ").strip()
    if ch == "1":
        try:
            n = int(input("Enter n (0-30): "))
            if not 0 <= n <= 30:
                raise ValueError
        except ValueError:
            print("Enter an integer between 0 and 30.")
            continue
        operations += 1
        print("Fibonacci series:", [fib(i) for i in range(n + 1)])
        print(f"Factorial({n}) =", fact(n))
        nums = read_numbers("Enter list of integers (space separated): ")
        if nums:
            print("Recursive sum:", list_sum(nums))
            nums.sort()
            try:
                t = int(input("Search value: "))
                idx = bin_search(nums, t, 0, len(nums) - 1)
                print("Sorted list:", nums)
                print(f"Found at index {idx}" if idx != -1 else "Not found")
            except ValueError:
                print("Invalid search value.")
    elif ch == "2":
        print("Default args       :", make_bill(100))
        print("Positional args    :", make_bill(100, 3, 12))
        print("Keyword args       :", make_bill(price=100, discount=10, qty=2))
        print("Total operations executed so far (global):", operations)
    elif ch == "3":
        nums = read_numbers("Enter integers (include negatives): ")
        if nums:
            cleaned = list(filter(lambda x: x >= 0, nums))
            evens = list(filter(lambda x: x % 2 == 0, cleaned))
            discounted = list(map(lambda x: round(x * 0.9, 2), cleaned))
            squared = list(map(lambda x: x ** 2, evens))
            operations += 1
            print("After removing negatives:", cleaned)
            print("Even numbers            :", evens)
            print("10% discounted values   :", discounted)
            print("Squares of evens        :", squared)
    elif ch == "4":
        print("Total operations executed:", operations)
        break
    else:
        print("Invalid choice.")
