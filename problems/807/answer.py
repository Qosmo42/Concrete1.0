s = input()
l = [int(n) for n in s.split(' ')]
print(f'Total = {sum(l)}')
print(f'Average = {sum(l)/len(l):.1f}')
