sum_male = 0
sum_female = 0
with open('read.dat', "r", encoding="utf-8") as f:
    for line in f:
        print(line)
        l = line.split(' ')
        if l[2] == '1': sum_male += 1
        if l[2] == '0': sum_female += 1
print(f'Number of males: {sum_male}')
print(f'Number of females: {sum_female}')
