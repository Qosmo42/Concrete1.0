l1 = [[0, 0], [0, 0]]
l2 = [[0, 0], [0, 0]]
print('Enter matrix 1:')
for i in range(2):
    for j in range(2):
        l1[i][j] = eval(input(f'[{i+1}, {j+1}]: '))
print('Enter matrix 2:')
for i in range(2):
    for j in range(2):
        l2[i][j] = eval(input(f'[{i+1}, {j+1}]: '))
print('Matrix 1:')
for i in range(2):
    print(f'{l1[i][0]} {l1[i][1]} ')
print('Matrix 2:')
for i in range(2):
    print(f'{l2[i][0]} {l2[i][1]} ')
print('Sum of 2 matrices:')
for i in range(2):
    print(f'{l1[i][0] + l2[i][0]} {l1[i][1] + l2[i][1]} ')
