# How a trace becomes a decision

Suppose the baseline gap from **O** to **r** is 128 ms. A new attempt takes 158 ms. A fixed tolerance may flag that change. But if most of the other gaps grew by about 27%, this pair is close to its old position relative to the rest of the phrase.

This example comes from the **Tired hands** fixture. It is a deliberately constructed slowdown. A longer gap has many possible causes. Keyprint cannot diagnose fatigue.

## 1. What is measured

For a phrase with *n* characters, the dedicated input records two sequences in milliseconds.

| Signal | Definition | Count |
| --- | --- | ---: |
| Press interval, DD | Next keydown minus current keydown | n − 1 |
| Hold, H | Keyup minus the corresponding keydown | n |

Holds may overlap. Releases are paired by physical key code, independent of their order. Modifier keys are not characters. Neither Enter nor time spent reading the prompt contributes to the score.

The browser ties each printable keydown to a matching input event that appends one character. A missing release, unmatched input, paste, or resuming after blur cannot train a profile. A pasted matching phrase gets no numeric score. Incorrect text stops the comparison. Backspace and Delete restart the sample. Timings must be finite and in (0, 3000] ms. The upper bound treats a long pause as a broken trace. This may exclude legitimate slow typists.

The demo accepts 8–64 code points, subject to keyboard event support. It expects a physical keyboard. Dead keys, AltGr, some IMEs, accessibility software, timer rounding and virtual keyboards may prevent measurement. Browser timestamps are event times, not hardware timestamps.

## 2. What enrollment keeps

Eight repetitions are a usability compromise inherited from the first prototype. For every position in each channel, compute the median *c* and median absolute deviation *MAD*. A few extreme samples have limited influence on a median. No sample is added during verification.

```text
spread = max(6 ms, min(0.40 × c, max(0.12 × c, MAD)))
```

A floor avoids division by a tiny value with stable training data. A ceiling limits how far a noisy position can relax the comparison. These are experimental choices. A template stores centers, spreads and an exclusion mask. The eight source samples are released once training finishes.

The interval rule excludes same-row neighbors and repeats on the unshifted ASCII QWERTY letter and digit rows. This preserves a v2.1 heuristic for sequences such as `12`. It does not model all layouts, physical key positions or shifted symbols. Holds on those keys are still measured. Three usable gaps are required. Below five, global pace correction is disabled because the ratio estimate has little independent evidence.

## 3. Correct the pace once

For every included gap, compute `observed / baseline`. Take their median, *p*. Divide all observed gaps by *p*, clipped into [0.72, 1.45] for display. If *p* falls outside that interval, request another check regardless of the score. The profile is never rescaled or rewritten.

In the opening example the median ratio is 1.273885. The 158 ms gap becomes **124.0 ms**, just 4.0 ms below baseline. Its spread is 15.36 ms and its local score is about **93.5 / 100**. Holds keep their original duration. Someone can pause between keys without holding each key down longer.

## 4. Score and explain

```text
distance   = abs(adjusted − center) / spread
similarity = 100 × (1 − min(4, distance) / 4)
score      = 0.40 × mean(included gap similarities)
           + 0.60 × mean(all hold similarities)
```

The mean is computed separately per channel, so longer phrases do not change the channel weights. Clipping limits a single position's influence. The table displays a tolerance of 1.40 spreads. At that boundary the local similarity is 65. The chart shows either measured or adjusted gaps. The score always uses the adjusted gaps.

- The score must be at least 65 before rounding.
- The pace guard must pass.
- A scored gap or hold with an absolute residual above **both** 200 ms and 1.25 times its baseline triggers review. This keeps clipping from hiding a major interruption.

The final percentage is a bounded similarity index. It has no calibrated probability interpretation. A visible 65% may be a rounded value slightly below the cutoff. The decision uses the unrounded value.

Development experiments on the first 24 CMU participants compared log distances, scaled deviations, partial and full pace correction, several thresholds and the individual signals. Holds were more useful early in enrollment. That motivated the 60% weight. A fixed threshold makes error counts easier to inspect. The held-out participants were reserved for the final comparison. The selected constants are heuristics and do not guarantee a target false-match rate.

## 5. What changes on a different keyboard

A scalar can handle broadly proportional drift. It cannot make one pair faster and the next pair slower independently. **Second keyboard** and **Slower pace** therefore use separate templates with a shared phrase verifier. The operator supplies the profile key and explicitly records eight samples under the new condition.

Only the selected template is compared. Searching every template for the highest score would give each attempt more ways to match. The device is never fingerprinted or guessed. A profile key is a local editing and portability control. It does not provide independent identity verification.

## Sources for the design questions

- [Dynamics in typewriting performance reflect mental fatigue during real-life office work](https://doi.org/10.1371/journal.pone.0239984) studies changes in typing over time. The paper does not validate the simulator's slowdown factor or diagnose tired hands from a short phrase.
- [Wahab et al., Shared Multi-Keyboard and Bilingual Datasets to Support Keystroke Dynamics Research](https://doi.org/10.1145/3508398.3511516) studies multiple physical keyboards and free text. Its results motivate device-specific testing. This project uses fixed text.
- [Killourhy and Maxion, CMU benchmark](https://www.cs.cmu.edu/~keystroke/) supplies the real timings used in the [evaluation](evaluation.md).
