"""Bounded, in-memory dataset audit; duplicate evidence is heuristic."""
import csv
import io
import random
import unicodedata
import warnings
from collections import Counter
from itertools import combinations

from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.metrics import accuracy_score, confusion_matrix, f1_score
from sklearn.model_selection import StratifiedGroupKFold, train_test_split
from sklearn.pipeline import make_pipeline

LABELS = ("ham", "spam")
MIN_ROWS = 20
MAX_ROWS = 400
MAX_CHARS = 600
MAX_CSV_BYTES = 1_100_000
MIN_NEAR_LENGTH = 25
NEAR_THRESHOLD = .75
PAIR_LIMIT = 12


def normalize(text):
    text = unicodedata.normalize("NFKC", text).casefold()
    return " ".join("".join(c if c.isalnum() else " " for c in text).split())


def _validated(rows):
    if not isinstance(rows, (list, tuple)) or not MIN_ROWS <= len(rows) <= MAX_ROWS:
        raise ValueError(f"Provide {MIN_ROWS} to {MAX_ROWS} data rows.")
    result = []
    for i, row in enumerate(rows, 1):
        if type(row) is not dict or set(row) != {"text", "label"}:
            raise ValueError(f"Data row {i} must contain text and label.")
        text, label = row["text"], row["label"]
        if (type(text) is not str or not 1 <= len(text) <= MAX_CHARS or
            any(ord(c) == 0 or 0xD800 <= ord(c) <= 0xDFFF for c in text) or
            not normalize(text)):
            raise ValueError(f"Data row {i} needs 1–{MAX_CHARS} text characters including a letter or number.")
        if type(label) is not str or label.strip().casefold() not in LABELS:
            raise ValueError(f"Data row {i} label must be ham or spam.")
        result.append({"text": text, "label": label.strip().casefold()})
    return result


def parse_csv(text):
    if type(text) is not str or len(text) > MAX_CSV_BYTES:
        raise ValueError("CSV must be UTF-8 text within the upload size limit.")
    try:
        if len(text.encode("utf-8")) > MAX_CSV_BYTES:
            raise ValueError("CSV exceeds the upload size limit.")
    except UnicodeEncodeError:
        raise ValueError("CSV must be valid UTF-8 text.") from None
    reader = csv.reader(io.StringIO(text.removeprefix("\ufeff"), newline=""), strict=True)
    rows = []
    try:
        if next(reader, None) != ["text", "label"]:
            raise ValueError("CSV must begin with the header text,label.")
        for index, row in enumerate(reader, 1):
            if len(row) != 2:
                raise ValueError(f"Data row {index} must have exactly two CSV fields. Quote text containing commas.")
            if index > MAX_ROWS:
                raise ValueError(f"Provide no more than {MAX_ROWS} data rows.")
            rows.append(dict(zip(("text", "label"), row)))
    except csv.Error:
        raise ValueError("Malformed CSV. Check the quoting and field lengths.") from None
    return _validated(rows)


def _groups(texts):
    normalized = [normalize(t) for t in texts]
    grams = [{t[i:i+3] for i in range(len(t)-2)} if len(t) >= MIN_NEAR_LENGTH else None
             for t in normalized]
    parent = list(range(len(texts)))

    def root(idx):
        while parent[idx] != idx:
            parent[idx] = parent[parent[idx]]
            idx = parent[idx]
        return idx

    edges = []
    for i,j in combinations(range(len(texts)), 2):
        if normalized[i] == normalized[j]:
            score, match = 1.0, "exact"
        elif grams[i] is not None and grams[j] is not None:
            shared = len(grams[i] & grams[j])
            union = len(grams[i]) + len(grams[j]) - shared
            score, match = shared/union, "near"
            if score < NEAR_THRESHOLD:
                continue
        else:
            continue
        a,b = root(i),root(j)
        parent[max(a,b)] = min(a,b)
        edges.append((i,j,score,match))
    return [root(i) for i in range(len(texts))], edges


def _counts(labels):
    counts = Counter(labels)
    return {label: counts[label] for label in LABELS}


def _group_split(labels, groups, seed):
    indexes = list(range(len(labels)))
    if len(set(groups)) < 5 or any(len({g for g,l in zip(groups,labels) if l == label}) < 2
                                  for label in LABELS):
        raise ValueError("Need at least five message groups overall and each label in at least two groups.")
    target = len(labels) / 5
    base = labels.count("spam") / len(labels)
    best = None
    with warnings.catch_warnings():
        # Small/uneven groups may yield unusable folds; those are filtered below.
        warnings.filterwarnings("ignore", message="The least populated class", category=UserWarning)
        for i in range(12):
            folds = StratifiedGroupKFold(5, shuffle=True, random_state=(seed+i) % 2**32)
            try:
                candidates = list(folds.split(indexes, labels, groups))
            except ValueError:
                continue
            for train,test in candidates:
                if not len(train) or not len(test):
                    continue
                if any({labels[j] for j in side} != set(LABELS) for side in (train,test)):
                    continue
                proportions = sum(abs(sum(labels[j]=="spam" for j in side)/len(side)-base)
                                  for side in (train,test))
                score = abs(len(test)-target)/len(labels)+proportions
                item = (score, tuple(map(int,test)), tuple(map(int,train)))
                if best is None or item < best:
                    best = item
    if best is None:
        raise ValueError("No usable group-disjoint fold contained both labels in both partitions. Add more independent groups.")
    return best[2],best[1]


def _measure(texts, labels, groups, edges, train, test, seed):
    train, test = set(train), set(test)
    overlap = {groups[i] for i in train} & {groups[i] for i in test}
    train_x, train_y = [texts[i] for i in sorted(train)], [labels[i] for i in sorted(train)]
    test_x, test_y = [texts[i] for i in sorted(test)], [labels[i] for i in sorted(test)]
    pipeline = make_pipeline(
        TfidfVectorizer(ngram_range=(1, 2), token_pattern=r"(?u)\b\w+\b", preprocessor=normalize),
        LogisticRegression(random_state=seed, max_iter=1000),
    )
    pipeline.fit(train_x, train_y)
    predicted = pipeline.predict(test_x)
    direct_crossings = []
    for i,j,score,match in edges:
        if i in test and j in train:
            i,j=j,i
        if i in train and j in test:
            direct_crossings.append((i,j,score,match))
    direct_crossings.sort(key=lambda x:(-x[2], x[3] != "exact", x[0], x[1]))
    # Pick one strongest example from each group first for useful provenance.
    paired = []
    for match in ("exact", "near"):
        strongest = next((pair for pair in direct_crossings if pair[3] == match), None)
        if strongest is not None:
            paired.append(strongest)
    covered = {groups[pair[0]] for pair in paired}
    for pair in direct_crossings:
        g = groups[pair[0]]
        if g not in covered:
            paired.append(pair)
            covered.add(g)
    if len(paired) < PAIR_LIMIT:
        one_per_group = set(paired)
        paired.extend(p for p in direct_crossings if p not in one_per_group)
    pairs = [{"trainText":texts[i],"testText":texts[j],"similarity":round(score,4),
              "match":match,"trainRow":i+1,"testRow":j+1}
             for i,j,score,match in paired[:PAIR_LIMIT]]
    return {
        "train":len(train),"test":len(test),
        "trainLabels":_counts(train_y),"testLabels":_counts(test_y),
        "accuracy":float(accuracy_score(test_y,predicted)),
        "spamF1":float(f1_score(test_y,predicted,pos_label="spam",zero_division=0)),
        "confusion":confusion_matrix(test_y,predicted,labels=list(LABELS)).tolist(),
        "overlapGroups":len(overlap),"overlapTestRows":sum(groups[i] in overlap for i in test),
        "pairs":pairs,
    }


def analyze(rows, seed=42):
    if type(seed) is not int or not 0 <= seed < 2**32:
        raise ValueError("Seed must be an integer from 0 to 4294967295.")
    rows = _validated(rows)
    texts = [x["text"] for x in rows]
    labels = [x["label"] for x in rows]
    if min(Counter(labels).get(label, 0) for label in LABELS) < 2:
        raise ValueError("Provide at least two messages with each label.")
    groups, edges = _groups(texts)
    random_train, random_test = train_test_split(
        list(range(len(texts))), test_size=.2, random_state=seed, stratify=labels)
    if any({labels[i] for i in subset} != set(LABELS) for subset in (random_train,random_test)):
        raise ValueError("Need more examples of the minority class to evaluate both labels.")
    group_train, group_test = _group_split(labels, groups, seed)
    group_labels = {}
    for group,label in zip(groups,labels):
        group_labels.setdefault(group,set()).add(label)
    conflicts = sum(len(values)>1 for values in group_labels.values())
    notices = [
        "The splits use different test rows. Their score gap is not a causal estimate, and grouping may raise, lower or leave a score unchanged.",
        "Grouping is heuristic: transitive links can connect messages that do not directly match. Displayed pairs are direct boundary matches, not a sample of all affected rows.",
        "The same TF-IDF and logistic regression pipeline is fitted independently on training rows for each split.",
    ]
    if conflicts:
        notices.append(f"{conflicts} groups contain conflicting labels; review those labels rather than silently removing rows.")
    return {
        "dataset":{"rows":len(texts),"labels":_counts(labels),"groups":len(group_labels),
                   "conflictingGroups":conflicts},
        "random":_measure(texts,labels,groups,edges,random_train,random_test,seed),
        "grouped":_measure(texts,labels,groups,edges,group_train,group_test,seed),
        "warnings":notices,"seed":seed,
    }


def demo_rows():
    """Artificial template-identity challenge, not realistic spam traffic."""
    rng = random.Random(24712)
    rows = []
    for group in range(40):
        label = LABELS[group % 2]
        # Opaque words contain no designed out-of-family label signal.
        template = " ".join("".join(rng.choices("abcdefghijklmnopqrstuvwxyz", k=7)) for _ in range(5))
        for variant in ("A", "B", "A", "C"):
            rows.append({"text":f"Training dispatch {template} confirmation batch {variant}","label":label})
    rng.shuffle(rows)
    return rows
