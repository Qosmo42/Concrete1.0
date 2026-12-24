l_ranking = ['1st', '2nd', '3rd']
l_scores = [[], [], []]
for i in range(3):
    print(f'The {l_ranking[i]} student:')
    for j in range(5):
        l_scores[i].append(eval(input()))
for k in range(3):
    print(f'Student {k+1}')
    print(f'#Sum {sum(l_scores[k])}')
    print(f'#Average {sum(l_scores[k])/5:.2f}')
