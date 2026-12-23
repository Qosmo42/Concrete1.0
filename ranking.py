import re
import subprocess
import sys
from functools import lru_cache
from pathlib import Path
from time import perf_counter

import numpy as np
import pandas as pd
from catboost import CatBoostClassifier
from lightgbm import LGBMClassifier

start = perf_counter()
root = Path(__file__).resolve().parent
data = Path(sys.argv[1]) if len(sys.argv) > 1 else root / 'data'
keys = ['search_id', 'item_id']

def log(message):
    print(f'{perf_counter()-start:.1f}s  {message}', flush=True)

@lru_cache(50000)
def words(text):
    return set(text.lower().split())

def overlap(query, title):
    q = words(query)
    return len(q.intersection(title.lower().split())) / max(len(q), 1)

@lru_cache(80000)
def tokens(text):
    return re.findall(r'[a-zа-я]+|\d+', text.lower().replace('ё', 'е'))

def similarity(query, title):
    query_words = tokens(query)
    title_words = tokens(title)

    prefixes = {word[:4] for word in title_words}
    matches = sum(word[:4] in prefixes for word in query_words)
    prefix_share = matches / max(len(query_words), 1)

    numbers = {word for word in query_words if word.isdigit()}
    missing_numbers = numbers.difference(title_words)
    starts_query = bool(query_words) and query_words == title_words[:len(query_words)]
    return prefix_share, -len(missing_numbers), int(starts_query), len(title_words)

def prepare(name):
    df = pd.read_csv(data / name, dtype={k: str for k in keys})
    if not df.search_id.is_monotonic_increasing:
        df = df.sort_values('search_id', kind='stable', ignore_index=True)
    log(f'{name} {df.shape}')

    freq = df.groupby(['day', 'item_id'], sort=False).price.transform('size')
    if 'target' in df:
        active = df.groupby('search_id', sort=False).target.transform('max') > 0
        df = df[active].copy()
    query = df.pop('query').fillna('')
    title = df.pop('title').fillna('')
    df['match_share'] = np.fromiter(map(overlap, query, title), dtype='float32')
    df['title_len'] = title.str.len()
    df['daily_shows'] = freq
    df['query_len'] = query.str.len()
    text_cols = ['prefix_share', 'number_diff', 'starts_query', 'title_words']
    rows = map(similarity, query, title)
    df[text_cols] = np.fromiter(rows, dtype=('float32', 4))
    del query, title, freq, rows

    group = df.groupby('search_id', sort=False)
    df['size_search'] = group.price.transform('size')
    for col in ['price', 'pctr', 'item_age_days', 'match_share']:
        df[col + '_rank'] = group[col].rank(pct=True)
    median_price = group.price.transform('median')
    df['price_diff'] = np.log1p(df.price.clip(lower=0)) - np.log1p(median_price.clip(lower=0))
    df['pctr_gap'] = group.pctr.transform('max') - df.pctr
    df['price_distance'] = df.price_vs_user_logcat_median_7d.abs()
    df['location_count'] = df.groupby(['search_id', 'location_id'], sort=False).price.transform('size')
    df['price_count'] = df.groupby(['search_id', 'price'], sort=False).price.transform('size')
    df['price_distance_rank'] = group.price_distance.rank(pct=True)
    df['pctr_mean_diff'] = df.pctr - group.pctr.transform('mean')
    df['pctr_position'] = group.pctr.rank(ascending=False)
    df['pctr_ratio'] = df.pctr / group.pctr.transform('max').replace(0, np.nan)
    df['shows_rank'] = group.daily_shows.rank(pct=True)
    df['age_days'] = np.floor(df.item_age_days)
    log('Признаки готовы')
    return df

def ndcg(df, score):
    def dcg(col):
        x = frame.sort_values(['search_id', col, 'item_id'], ascending=[True, False, True])
        pos = x.groupby('search_id', sort=False).cumcount() + 1
        gain = x.target.where(pos <= 10, 0) / np.log2(pos + 1)
        return gain.groupby(x.search_id, sort=False).sum()

    frame = df[keys + ['target']].assign(score=np.asarray(score))
    ideal = dcg('target')
    return (dcg('score') / ideal.replace(0, np.nan)).mean()

def predict(train, val, features, method):
    params = dict(n_estimators=100, learning_rate=.06, num_leaves=23, min_child_samples=150, random_state=21, n_jobs=6, verbosity=-1)
    if method == 'CatBoost':
        model = CatBoostClassifier(iterations=270, depth=7, learning_rate=.09,
                                   random_seed=21, thread_count=6, verbose=False,
                                   allow_writing_files=False)
    else:
        model = LGBMClassifier(**params)
    weights = train.target.clip(lower=1)
    model.fit(train[features], train.target > 0, sample_weight=weights)
    return model.predict_proba(val[features])[:, 1]

def main():
    df = prepare('train.csv.gz')
    days = sorted(df.day.unique())
    features = df.columns.drop(keys + ['day', 'target']).tolist()
    train = df[df.day < days[-2]]
    val = df[df.day >= days[-2]]
    log(f'Валидация за дни {days[-2]} и {days[-1]}, выдач {val.search_id.nunique()}')

    extra_features = [
        'daily_shows', 'query_len', 'prefix_share', 'number_diff', 'starts_query',
        'title_words', 'price_count', 'price_distance_rank', 'pctr_mean_diff',
        'pctr_position', 'pctr_ratio', 'shows_rank', 'age_days'
    ]
    base = [col for col in features if col not in extra_features]
    models = {'Базовый LightGBM': base, 'LightGBM': features, 'CatBoost': features}
    ensembles = {
        'Среднее двух моделей': ['LightGBM', 'CatBoost'],
        'Среднее трёх моделей': list(models)
    }

    preds = {}
    for name, cols in models.items():
        preds[name] = predict(train, val, cols, name)
    for name, members in ensembles.items():
        preds[name] = np.mean([preds[m] for m in members], axis=0)

    scores = {name: ndcg(val, pred) for name, pred in preds.items()}
    for name, score in scores.items():
        log(f'{name} — NDCG@10 = {score:.8f}')

    best = max(scores, key=scores.get)
    log(f'Лучший результат — {best}')
    for day in days[-2:]:
        mask = val.day == day
        for name in dict.fromkeys(['Базовый LightGBM', best]):
            score = ndcg(val[mask], preds[name][mask])
            log(f'День {day}, {name} — {score:.8f}')
    del train, val, preds

    test = prepare('test.csv.gz')
    selected = ensembles.get(best, [best])
    pred = np.mean([predict(df, test, models[name], name) for name in selected], axis=0)
    save_submission(test, pred)

def save_submission(test, pred):
    sample = pd.read_csv(data / 'sample_submission.csv', dtype={k:str for k in keys})
    result = sample[keys].merge(test[keys].assign(score=pred), on=keys, how='left', validate='1:1')
    assert len(result) == len(test) and np.isfinite(result.score).all()
    csv = root / 'submission.csv'
    result.to_csv(csv, index=False)
    log(f'Сохранено прогнозов — {len(result)}')

    tmp = root / 'submission-temp.txt'
    tmp.unlink(missing_ok=True)
    subprocess.run([sys.executable, root / 'pack_submission.py', csv,
                    '--candidates', data / 'test.csv.gz', '--output', tmp], check=True)
    tmp.replace(root / 'submission-top10.txt')
    log('Ответ упакован')

if __name__ == '__main__':
    main()
