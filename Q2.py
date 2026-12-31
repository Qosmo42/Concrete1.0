
marks = [78, 35, 92, 40, 61]


marks_tuple = tuple(marks)

print("Marks list:", marks)
print("Type of marks list:", type(marks))

print("Marks tuple:", marks_tuple)
print("Type of marks tuple:", type(marks_tuple))

print("Highest mark:", max(marks))
print("Lowest mark:", min(marks))

students_at_least_40 = (
    (marks[0] >= 40)
    + (marks[1] >= 40)
    + (marks[2] >= 40)
    + (marks[3] >= 40)
    + (marks[4] >= 40)
)

print("Students scoring at least 40:", students_at_least_40)

all_marks_valid = (
0 <= marks[0] <= 100
and 0 <= marks[1] <= 100
and 0 <= marks[2] <= 100
and 0 <= marks[3] <= 100
and 0 <= marks[4] <= 100
)

print("Are all marks between 0 and 100?", all_marks_valid)

marks[0] = 80
print("List after changing its first element:", marks)
try:
    marks_tuple[0] = 80
except TypeError:
    print("Tuple element was not changed: tuples are immutable.")
