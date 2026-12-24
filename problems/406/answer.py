while True:
    cm = eval(input())
    if cm == -9999: break
    kg = eval(input())
    bmi = kg / (cm / 100)**2
    print(f'BMI: {bmi:.2f}')
    if bmi < 18.5: print('State: under weight')
    elif bmi >= 18.5 and bmi < 25: print('State: normal')
    elif bmi >= 25.0 and bmi < 30: print('State: over weight')
    else: print('State: fat')
