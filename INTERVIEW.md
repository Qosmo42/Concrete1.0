# SplitLab interview walkthrough

**30-second pitch:** “I wanted to see whether a spam classifier was recognizing new messages or just familiar templates. SplitLab compares an ordinary random split with a duplicate-group-disjoint split, holding the model recipe fixed. I can inspect which groups crossed the split instead of guessing from accuracy alone.”

1. Run the synthetic benchmark and show the train/test group-overlap evidence.
2. Open an example group and explain why the messages resemble one another.
3. Show both test results. Explain that the stricter split forbids overlap in detected groups, but that score differences are not a controlled causal estimate.
4. Point to the train-only TF-IDF fit and explain why fitting its vocabulary before splitting would be another kind of leakage.
5. End with one concrete next step: repeat on the public UCI dataset and document what actually changes. For deployment, reserve a fresh source- or time-disjoint holdout reflecting the intended use.

**What to claim:** be clear that this starter was AI-assisted. Describe checks and changes you personally performed, for example which duplicates you added to a sample, how you confirmed the split, and what the findings changed about your evaluation. Do not claim deployment, real-world accuracy, or external validation until you have done and documented it.
