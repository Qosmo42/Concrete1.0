set_x = set()
set_y = set()
print("Enter group X's subjects:")
while True:
    s = input()
    if s == 'end': break
    set_x.add(s)
print("Enter group Y's subjects:")
while True:
    s = input()
    if s == 'end': break
    set_y.add(s)
print(sorted(set_x.union(set_y)))
print(sorted(set_x.intersection(set_y)))
print(sorted(set_y.difference(set_x)))
print(sorted(set_y.symmetric_difference(set_x)))
