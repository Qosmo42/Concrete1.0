# LooseQualia6

**A creature that looks at a picture and decides what to do to it next.**

LooseQualia 3 to 5 wandered between things. This one wanders between *operations*. It looks, picks one of its hands, paints with FLUX.2 klein, looks
again, and remembers how that went. The habit part comes from [Taipumus](https://github.com/anttiluode/Taipumus).

![Groups of four: damaged, Kaamos, Ullakko, hidden original](twins.jpg)
*Groups of four: the damaged picture, what Kaamos made of it, what Ullakko made of it, and the original they never saw.*

```
python3.13 -m pip install -r requirements.txt
python3.13 loose6.py        # http://127.0.0.1:8066
```

Needs about 12 GB of graphics memory; made on an RTX 3060, 3 to 4 seconds per painting. Close LooseQualia5 first. The first start lets Qwen read the
wordings once (a minute or two); after that Qwen stays off the card.

## Two ways to live

**Twins.** Kaamos (*polar night*) was raised mostly on dark, foggy and snowy pictures. Ullakko (*attic*) mostly on faded, blurred and scratched ones. They began
with the same empty mind. The studio dreams up a place, damages it, and gives both the same ruin. A hidden original tells each how much closer it came, and they go on
learning while you watch. You can swap their habits, or change how far they trust them.

**Imagine.** The dreamer plays with golden hour, mist, first snow, moonlight, aurora, autumn, rain and oil paint. There is no right answer here: your 👍 and 👎 are its
only teacher. It starts with no taste and becomes yours.

![A picture passing through the dreamer's hands](imagine.jpg)

**Give it your photo** works in both. Nothing leaves your computer. Every picture is kept in `runs/` with a small diary; delete `runs/` to have the newborns back.

The text under each picture is put together from the numbers behind the choice. It is not a language model talking.

## What we found

Details: [RESULTS.md](RESULTS.md). Of six [predictions written beforehand](PREDICTIONS.md), one held, two were partly right and three failed.

- **The hands are not what we named them.** The best cure for a dark picture was "restore natural colours", not "brighten to daylight". The creature found that out by trying.
- **Upbringing shows.** On unseen photographs the twins reached for a different first hand 76% of the time. From the same grey winter locomotive, one kept the winter and
  the other grew a summer.
- **Habit is for unreliable eyes.** Not for clear sight, where it mostly just calmed curiosity, and not for blindness. It helped most when the creature could see but could
  not quite trust what it saw. This was found afterwards and needs its own test.

## Limits

The pictures are FLUX's own, so it repairs its own world. The eye's ten numbers, the six hands and the learning rule are designed; only what each hand is good for, and the habits, are
learned. FLUX repaints everything each time, so every hand also does small harm. Operations are wordings, not yet directions inside the model.

## Next

1. Operation slots: can "warm the light" be a direction found across many pictures, instead of a sentence?
2. Test the unreliable-eyes result with a prediction written first.
3. Let the creature keep a hand that it found by itself.

Files: `world.py` pictures and damage, `hands.py` FLUX, `eye.py` sight and the teacher's ruler, `mind.py` expectation and habit, `atlas.py` + `lives.py` childhood,
`twins.py` the unseen photographs, `why_habit.py` the follow-up, `loose6.py` the studio. Tests: `python3.13 -m unittest test_loose6`.
