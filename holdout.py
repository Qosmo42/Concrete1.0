import csv
from statistics import mean
from experiment import ROOT, interval, trials

METHODS = ('hill_unseen', 'random', 'archive', 'swap')


def run():
    rows = list(trials(range(1000, 1100), METHODS))
    with (ROOT / 'holdout.csv').open('w', newline='') as f:
        writer = csv.writer(f, lineterminator='\n')
        writer.writerow('domain seed method coverage best_sum unique'.split())
        writer.writerows(rows)
    for domain in ('projects', 'facilities'):
        data = {(s,m): (hv, quality) for d,s,m,hv,quality,_ in rows if d == domain}
        for m in METHODS:
            values = [data[s,m] for s in range(1000,1100)]
            delta = [data[s,'swap'][0] - data[s,m][0] for s in range(1000,1100)]
            print(domain, m, 'coverage, best', *(round(mean(col),5) for col in zip(*values)),
                  'swap delta pp [mean, low, high]', interval(delta),
                  'W/T/L', sum(d>0 for d in delta), delta.count(0), sum(d<0 for d in delta))


if __name__ == '__main__':
    run()
