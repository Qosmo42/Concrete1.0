row = eval(input())
col = eval(input())
def compute(row, col):
    for r in range(row):
        for c in range(col):
            print(f'{c-r:4}', end="")
        print()
compute(row, col)
