l1 = [0, 0, 0]
l2 = [0, 0, 0]
l3 = [0, 0, 0]
l4 = [0, 0, 0]
print('Week 1:')
for i in range(3):
    l1[i] = eval(input(f'Day {i+1}:'))
print('Week 2:')
for i in range(3):
    l2[i] = eval(input(f'Day {i+1}:'))
print('Week 3:')
for i in range(3):
    l3[i] = eval(input(f'Day {i+1}:'))
print('Week 4:')
for i in range(3):
    l4[i] = eval(input(f'Day {i+1}:'))
l = l1 + l2 + l3 + l4
print(f'Average: {sum(l)/len(l):.2f}')
print(f'Highest: {max(l)}')
print(f'Lowest: {min(l)}')
