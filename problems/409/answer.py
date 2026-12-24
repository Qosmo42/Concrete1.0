nami = chopper = null = 0
for i in range(5):
    v = eval(input())
    if v == 1: nami += 1
    elif v == 2: chopper += 1
    else: null +=1
    print(f'Total votes of No.1: Nami =  {nami}')
    print(f'Total votes of No.2: Chopper =  {chopper}')
    print(f'Total null votes =  {null}')
if nami > chopper:
    print(f'=> No.1 Nami won the election.')
elif nami < chopper:
    print(f'=> No.2 Chopper won the election.')
else:
    print('=> No one won the election.')
