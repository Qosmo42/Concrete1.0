l = [eval(input()) for i in range(9)]
max_value = max(l)
min_value = min(l)
print(f'Index of the largest number {max_value} is: ({l.index(max_value)//3}, {l.index(max_value)%3})')
print(f'Index of the smallest number {min_value} is: ({l.index(min_value)//3}, {l.index(min_value)%3})')
