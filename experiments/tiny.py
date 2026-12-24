"""Atención posicional recurrente sin dependencias. Solo símbolos sintéticos."""
import argparse
import json
import math
import random
import resource
import time

N = 5


def symbols(number):
    return tuple(number // 10**i % 10 for i in range(N))


def split(seed):
    ids = random.Random(seed).sample(range(10**N), 8000)
    data = list(map(symbols, ids))
    return data[:3000], data[3000:6000], data[6000:7000], data[7000:]


class Pointer:
    def __init__(self, seed, passes):
        rng = random.Random(seed)
        self.passes = passes
        self.w = [[[rng.uniform(-.05, .05) for _ in range(N)] for _ in range(N)]
                  for _ in range(3)]

    def row(self, task, i):
        logits, derivatives = [], []
        for a, b in zip(self.w[0][i], self.w[1+task][i]):
            h = grad = 0.
            for _ in range(self.passes):
                update = math.tanh(a + .5*b + .25*h)
                grad += (1-update**2)*(1+.25*grad)
                h += update
            logits.append(4*h)
            derivatives.append(4*grad)
        exp = [math.exp(x-max(logits)) for x in logits]
        total = sum(exp)
        return [x/total for x in exp], derivatives

    def step(self, x, task):
        for i, y in enumerate(x[::-1] if task else x):
            p, derivative = self.row(task, i)
            mass = sum(v for v, token in zip(p, x) if token == y)
            for j, token in enumerate(x):
                delta = .025 * derivative[j] * p[j] * ((token == y)/mass - 1)
                self.w[0][i][j] += delta
                self.w[1+task][i][j] += .5*delta


def evaluate(net, data, task):
    rows = [net.row(task, i)[0] for i in range(N)]
    correct = 0
    for x in data:
        pred = []
        for row in rows:
            scores = [0.]*10
            for token, prob in zip(x, row):
                scores[token] += prob
            pred.append(max(range(10), key=scores.__getitem__))
        correct += tuple(pred) == (x[::-1] if task else x)
    return correct/len(data)


def run(seed, passes, replay, final):
    first, second, dev, test = split(seed)
    held = test if final else dev
    start = time.perf_counter()
    net = Pointer(seed, passes)
    initial = evaluate(net, held, 0)
    for x in first:
        net.step(x, 0)
    before = evaluate(net, held, 0)
    inverse_before = evaluate(net, held, 1)
    for i, x in enumerate(second):
        if replay and i % 5 == 0:
            net.step(first[i], 0)
        else:
            net.step(x, 1)
    after = evaluate(net, held, 0)
    inverse = evaluate(net, held, 1)
    return dict(seed=seed, k=passes, replay=replay, final=final, initial=initial,
                copy_before=before, reverse_before=inverse_before, copy_after=after,
                reverse_after=inverse, loss_pp=round(100*(before-after), 3),
                seconds=round(time.perf_counter()-start, 4),
                rss_kib=resource.getrusage(resource.RUSAGE_SELF).ru_maxrss)


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("--final", action="store_true")
    args = parser.parse_args()
    for seed in (11, 23, 47):
        for k in (1, 2):
            for replay in (False, True):
                print(json.dumps(run(seed, k, replay, args.final)), flush=True)
