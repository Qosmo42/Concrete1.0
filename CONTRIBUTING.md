# Contributing

The most valuable contribution is a measurement, not an opinion.

## Add benchmark results

1. Run the benchmark on a model or app that is not covered yet (see
   "Run it yourself" in the README; testing in the app itself needs no API key).
2. Open a pull request adding your files under `results/` (and raw answers
   under `bench/manual-<label>/` for runs collected from an app).
3. State the model/app, date, number of runs, and how answers were collected.
   Small samples are welcome when their limits are stated. Results that hide
   the instruction's own cost or dropped facts will be sent back.

## Improve the wording

Open an issue with before/after answers showing the proposed wording saves
more without losing facts, steps or safety warnings. A shorter instruction
that makes users ask again is a regression, not an improvement.

## Translate

Add `instructions/<lang>.md` (Lite, Full, fresh-start prompt) and, if you
can, `README.<lang>.md`. Keep the quality guard sentence intact in meaning:
never drop a fact, step or safety warning just to be shorter.

## Ground rules

- No marketing claims without a measurement behind them.
- Keep the benchmark standard-library only.
- Contributions are under the MIT license.
