# What the audit measures

**Leakage risk:** two rows can differ and still be near copies of one template. If copies land on both sides, performance on the test rows may overstate generalization to unseen templates. An overlap count flags that opportunity; it does not prove that any particular correct prediction came from memorization.

**Fair model comparison:** both protocols use the same model and features. The vectorizer vocabulary, IDF weights, and logistic-regression coefficients are estimated only from training rows in that protocol. Neither split sees features fitted on the held-out test rows.

**Grouping rule:** Normalize with Unicode NFKC and case folding, then collapse punctuation and whitespace into spaces. Group identical normalized text. For normalized messages of at least 25 characters, also link pairs with character-trigram Jaccard similarity of at least 0.75. Jaccard is shared three-character sequences divided by the union of their sequence sets. Groups are connected components, so two members can belong to the same group through a third message even if they are not directly similar enough.

**Choosing a grouped split:** Try deterministic stratified-group fold candidates and choose one close to a 20% test set and the original class proportions. Do not select the split based on model scores. When no valid split exists, revise the dataset rather than reporting a misleading result.

**Different test sets:** the ordinary and stricter splits change train/test membership, class proportions, and which templates are difficult. Group-aware stratification may only approximate the intended ratio. A result can go in either direction. Check group overlap, class support and confusion counts, not just a single headline score.

**Grouping is a heuristic, not ground truth:** similar wording is a signal, not proof that two messages share a source. Related campaigns can evade similarity checks; unrelated short messages can match. A disjoint split guarantees separation only for the groups this audit discovers, not all possible sources of leakage. Review example groups and consider stronger boundaries such as campaign, sender or time where data and permissions allow.

**Benchmark vs. validation:** the included data are synthetic and deliberately exercise recurring templates. Do not claim production spam-filter accuracy, a causal effect size, or independent validation. An evaluation for deployment needs a separate holdout representative of intended use and should report class support and metrics appropriate to the cost of false positives and false negatives.

## One useful follow-up

Run on the public [UCI SMS Spam Collection](https://archive.ics.uci.edu/dataset/228/sms+spam+collection) and write down corpus provenance, number of groups, overlap counts, split sizes, and scores for each protocol. Convert a documented sample of up to 400 public rows to `text,label` with independent groups of both labels; keep attribution to Almeida and Hidalgo. UCI lists the collection as [CC BY 4.0](https://creativecommons.org/licenses/by/4.0/). Do not republish raw message text in screenshots or reports; never substitute a personal message archive. This external comparison tests the audit beyond the synthetic fixture, but it does not make this historical SMS collection representative of a current deployment.
