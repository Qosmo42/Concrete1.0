# Results, 20 December 2026

Childhood: 12 photographs (painted by FLUX) in 48 states, all six hands tried on each, 288 edits at 384 pixels. Gain = how many points closer to the hidden original
(half DINOv2 patches, half colour; 0 means identical). A life is 60 pictures, one choice each. Brackets are 95% intervals over lives, not over photographs.

| | Prediction | Outcome |
|---|---|---|
| 1 | The hand made for an injury is best for at least 5 of 6 | **Failed**: 2 of 6 (grey, scratch) |
| 2 | At least 70% of the best possible gain on unseen photographs, and above the best fixed hand | **Partly**: 50%; above the fixed hand by 1.2 [1.0, 1.5] |
| 3 | Habit adds 5% or more when blind, under 5% with clear eyes | **Failed, reversed**: blind +3.8% (interval includes zero), clear +13.9% |
| 4 | Twins start differently at least half the time | **Held**: 76% [70, 81] |
| 5 | Swapping habits changes the first hand under 25% with clear eyes, over 50% when blind | **Partly**: 36% [30, 41] and 61% [48, 74] |
| 6 | Twins' pictures differ more than repeats in at least 60% of photographs | **Failed**: 4 of 8 |

I count 2 and 5 as partly right. By the rule written beforehand, prediction 3 failing for the blind counts against habit being a general aid here.

## What each hand really does (three photographs per injury)

| Injury | light | clear | colour | sharpen | repair | thaw |
|---|---:|---:|---:|---:|---:|---:|
| dark | 18.9 | 31.7 | **36.9** | 30.8 | 27.3 | 0.2 |
| fog | 1.3 | 13.2 | **13.7** | 12.5 | -2.8 | -26.0 |
| grey | -2.7 | 7.8 | **9.2** | -6.9 | -0.4 | -12.9 |
| blur | -20.2 | -10.5 | -9.2 | -11.2 | **-2.7** | -36.4 |
| scratch | -25.2 | 1.9 | -10.2 | -4.2 | **5.9** | -14.5 |
| snow | -1.9 | **4.5** | 1.9 | 1.1 | 1.7 | -2.9 |
| none | -29.2 | -12.0 | -12.7 | -10.5 | **-4.7** | -42.1 |

No hand cures blur; leaving it alone is best. "Light" overexposes. "Thaw" replaces streets with lawns. On an undamaged picture every hand does harm.

## Twins on eight unseen photographs (real edits, up to three each)

Average distance from the original: damaged 47.3, after Kaamos 31.7, after Ullakko 41.7. Kaamos came closer in 6 of 8. These are one life each, and every one of these pictures
has an injury from Kaamos's world that is usually the larger one, so this does not show that its upbringing is better in general.

## Habit and unreliable eyes (exploratory, `why_habit.py`)

The surprise in prediction 3 suggested that habit only held curiosity back. So curiosity was tuned first and habit added on top. Gain per picture over a life:

| Eyes | Tuned, no habit | With habit | Habit adds |
|---|---:|---:|---:|
| Clear | 4.15 | 4.47 | 0.32 [0.17, 0.48] |
| **Unreliable** (heavy noise on every look) | 0.33 | **1.65** | **1.32 [1.12, 1.52]** |
| Blind | 4.22 | 4.14 | -0.08 [-0.22, 0.05] |

- Most of the clear-eyed advantage was indeed calmer curiosity: without any habit, tuning it raised the gain from 2.57 to 4.15.
- With unreliable eyes habit made a real difference, and on unseen photographs too: 0.64 to 3.00.
- But the unreliable creature still did **worse than the blind one**, which learned to use one good hand. It believes its noisy eyes too much. Habit protects against that; a mind that
  knew how noisy its eyes are might not need the protection. That rival explanation is untested.
- The best trust was the largest one tried (32), so the true optimum may be higher.

The published twins use the settings from the planned run, not the better-tuned ones.
