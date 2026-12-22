# Name: Rajesh Rauta
# Roll No: RU-25-11107
# Unit: 1
# Question: 1.3 - Immutable Student Gradebook Analytics


def get_marks(msg):
    while True:
        try:
            m = int(input(msg))
            if 0 <= m <= 100:
                return m
        except ValueError:
            pass
        print("Enter marks between 0 and 100.")


def grade(p):
    if p >= 90: return "A"
    if p >= 75: return "B"
    if p >= 60: return "C"
    if p >= 40: return "D"
    return "F"


n = int(input("Number of students: "))
data = []
for _ in range(n):
    roll = input("Roll no: ")
    name = input("Name: ")
    marks = tuple(get_marks(f"  Marks in subject {i} (0-100): ") for i in range(1, 5))
    data.append((roll, name, marks))
students = tuple(data)                     # nested tuple of tuples

results = []
for roll, name, (m1, m2, m3, m4) in students:      # tuple unpacking
    total = m1 + m2 + m3 + m4
    pct = total / 4
    results.append((roll, name, total, pct, grade(pct)))
results = tuple(results)

print(f"\n{'Roll':<8}{'Name':<15}{'Total':>7}{'Percent':>10}{'Grade':>7}")
print("-" * 47)
for roll, name, total, pct, g in results:
    print(f"{roll:<8}{name:<15}{total:>7}{pct:>9.2f}%{g:>7}")

topper = max(results, key=lambda r: r[3])
lowest = min(results, key=lambda r: r[3])
print(f"\nClass topper : {topper[1]} ({topper[3]:.2f}%)")
print(f"Lowest scorer: {lowest[1]} ({lowest[3]:.2f}%)")

print("Subject-wise averages:")
for i, col in enumerate(zip(*(s[2] for s in students)), start=1):
    print(f"  Subject {i}: {sum(col) / len(col):.2f}")

passed_all = sum(all(m >= 40 for m in s[2]) for s in students)
print("Students passing all subjects (>=40 each):", passed_all)

ranked = tuple(r[1] for r in sorted(results, key=lambda r: r[3], reverse=True))
print("Ranked students:", ranked)
