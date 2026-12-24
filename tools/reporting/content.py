"""Facts and descriptions shared by the report and slides."""

import json
from html import escape

from anirank.results import load_results
from anirank.settings import CONFIG, DOCUMENTS

out = DOCUMENTS
data = load_results()
metadata = CONFIG / "documents"
author = json.loads((metadata / "author.json").read_text())
sections = json.loads((metadata / "sections.json").read_text())
student = author["student"]
profile = data["profile"]
table = data["metrics"]
leader = max(table, key=lambda m: table[m]["ndcg"])
models = {
    "Popularity": "Count training ratings per title. Each fan starts with the same order, then training items are removed.",
    "CF": "Keep up to 12 hash-selected likes per user. Item cosine is co-like count divided by the geometric mean of supports. Sum similarity to the fan’s likes.",
    "ALS": "MLlib fits explicit ratings with rank 12, five iterations and regularization 0.12. Clip scores to 1–10 and use the training mean for unseen factors.",
    "Content": "Split genres into tags. Count tags in the same liked profile and sum matching counts per candidate. Broadly tagged titles can gain an advantage.",
}
headers = ["Model", "P@10", "R@10", "NDCG@10", "RMSE", "MAE"]
rows = [
    [m]
    + [
        f"{v[k]:.4f}" if k in v else "—"
        for k in ["precision", "recall", "ndcg", "rmse", "mae"]
    ]
    for m, v in table.items()
]
why = f"{leader} leads with NDCG@10 of {table[leader]['ndcg']:.4f}. " + (
    "Frequently rated titles are likely to occur in held-out histories. Uniform catalog sampling adds many obscure alternatives, which can favor the popularity baseline. ALS optimizes rating error and can rank niche titles highly."
    if leader == "Popularity"
    else "The leader places more relevant results near the top on average. Check how the candidate pool affects this advantage."
)
timing = "  /  ".join(
    f"{r['rows']:,} rows in {r['seconds']} s" for r in data["benchmark"]
)
bench = "Each measurement times one Spark group-by and mean by anime ID on an already cached subset. Job startup and warm-up can dominate small differences. These single observations do not establish linear scaling."
method = f"Hold out pairs where xxhash64 of user, item and seed 411 modulo five is zero. The shared split has {profile['train']:,} training pairs and {profile['test']:,} test pairs."
sample = f"Select {len(data['picks'])} fans by seeded hash with at least one like in each split. Combine every test item with 300 hash-sampled catalog titles and remove training pairs. All models score the same {profile['candidates']:,} candidates. Break ties by lower anime ID."
source = escape(author["source"], quote=True)
