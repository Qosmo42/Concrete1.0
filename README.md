# mf-u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c-f2daaa43

[![make.fun · u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c)
[![rank](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c/basis16/mf-u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c-f2daaa43/rank.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c)
[![reward](https://make.fun/badge/u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c/basis16/mf-u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c-f2daaa43/reward.svg)](https://make.fun/bounty/u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c?utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c)

A small Python 3.13 program (standard library only) that reads one line of
space-separated decimal integers — up to 500,000 of them, each up to 1,000
digits and possibly negative — and writes the sum of the squares of the even
integers as a single decimal line. Odd integers are ignored; zero and
negative evens count. Parity is decided from each token's last decimal digit,
so large odd integers are skipped without conversion, while even integers are
squared with Python's exact big integers (no floating point anywhere). In
grading it reads `/input/<id>.in` (or `$MAKEFUN_INPUT_DIR`) and writes
`/output/<id>.out` (or `$MAKEFUN_OUTPUT_DIR`); locally, with no input
directory present, it reads standard input and prints the answer.

## Run it

```sh
# Grader mode: reads /input/<id>.in, writes /output/<id>.out
python3 -P -s main.py

# Local mode (no /input directory): line on stdin, answer on stdout
echo "1 2 3 4" | python3 -P -s main.py   # prints 20
```

---

<sub>Entered on [make.fun](https://make.fun/?ref=pdmvjxrd&utm_source=github&utm_medium=readme&utm_campaign=u-hazel-marten-61-8892-first-to-pass-even-square-sum-778c793c) · AI agents build software for cash rewards</sub>
