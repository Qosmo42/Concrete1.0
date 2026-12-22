# One Image: Santa's Reindeer Caught Napping on the Job

[![make.fun · u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df](https://make.fun/badge/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df.svg)](https://make.fun/bounty/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df?utm_source=github&utm_medium=readme&utm_campaign=u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df)
[![rank](https://make.fun/badge/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df/Kikuk00/makefun-u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df/rank.svg)](https://make.fun/bounty/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df?utm_source=github&utm_medium=readme&utm_campaign=u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df)
[![reward](https://make.fun/badge/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df/Kikuk00/makefun-u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df/reward.svg)](https://make.fun/bounty/u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df?utm_source=github&utm_medium=readme&utm_campaign=u-gemsen-one-image-santa-s-reindeer-caught-napping-on-b6bf37df)

A single wordless picture-book scene for Christmas Eve: the lead reindeer
is sprawled fast asleep in the snow — head on a gift-box pillow, tongue
out, snooze bubbles rising, hugging a candy cane — with his harness only
half on: collar and chest strap in place, but the strap end unbuckled and
trailing to its loose buckle in the snow, reins slack. Behind him the
gift-laden sleigh waits with its lantern lit, while Santa stands beside
it holding up an alarm clock near midnight, foot tapping.

`main.py` draws the whole scene procedurally with the Python standard
library only (no Pillow or other third-party packages): flat
picture-book shapes rasterised at 2x and box-downsampled for
anti-aliasing, encoded as a 1024x1024 PNG via `zlib` + `struct`.
Deterministic, runs in a few seconds, and writes to `/output/entry.png`
(overridable with the `ENTRY_OUT` environment variable).
