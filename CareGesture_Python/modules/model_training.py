"""Phase 2 ML training & comparison pipeline (Dummy baseline, KNN, RBF SVM, Random Forest).

Includes FS-A / FS-B / FS-C feature-set comparison, GroupKFold validation,
training-only StandardScaler inside sklearn Pipeline, latency, and model size.
"""

import time
from typing import Any, Dict, List, Tuple
import joblib
import numpy as np
import pandas as pd
from sklearn.dummy import DummyClassifier
from sklearn.ensemble import RandomForestClassifier
from sklearn.metrics import (
    accuracy_score,
    confusion_matrix,
    f1_score,
    precision_score,
    recall_score,
)
from sklearn.model_selection import GroupKFold, GroupShuffleSplit, cross_val_score, train_test_split
from sklearn.neighbors import KNeighborsClassifier
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler
from sklearn.svm import SVC

from config import DATASET_PATH, MODEL_PATH
from modules.landmark_extraction import FeatureSetId, build_feature_vector, feature_column_names


def load_dataset(csv_path=DATASET_PATH) -> pd.DataFrame:
    df = pd.read_csv(csv_path)
    required = ["label", "participant_id", "session_id", *feature_column_names()]
    missing = [col for col in required if col not in df.columns]
    if missing:
        raise ValueError(f"Dataset missing required columns: {missing[:5]}")
    return df


def split_leakage_free(
    df: pd.DataFrame, test_size: float = 0.25, seed: int = 42
) -> Tuple[pd.DataFrame, pd.DataFrame, str]:
    """Participant-grouped split first; falls back to session-grouped then stratified."""
    for col in ("participant_id", "session_id"):
        groups = df[col].astype(str)
        if groups.nunique() >= 2:
            splitter = GroupShuffleSplit(n_splits=1, test_size=test_size, random_state=seed)
            train_idx, test_idx = next(splitter.split(df, df["label"], groups=groups))
            return df.iloc[train_idx].copy(), df.iloc[test_idx].copy(), col

    train_df, test_df = train_test_split(
        df, test_size=test_size, random_state=seed, stratify=df["label"]
    )
    return train_df.copy(), test_df.copy(), "stratified_fallback"


def _build_matrix(df: pd.DataFrame, feature_set: FeatureSetId) -> np.ndarray:
    cols = feature_column_names()
    raw = df[cols].to_numpy(dtype=np.float32)
    return np.vstack([build_feature_vector(row, feature_set) for row in raw])


def train_and_evaluate(
    csv_path=DATASET_PATH,
    model_path=MODEL_PATH,
    feature_set: FeatureSetId = "FS-C",
    seed: int = 42,
    eval_conf_threshold: float = 0.65,
) -> Dict[str, Any]:
    df = load_dataset(csv_path)
    train_df, test_df, split_used = split_leakage_free(df, seed=seed)
    classes = sorted(df["label"].unique().tolist())

    X_train = _build_matrix(train_df, feature_set)
    y_train = train_df["label"].to_numpy()
    X_test = _build_matrix(test_df, feature_set)
    y_test = test_df["label"].to_numpy()

    candidates: Dict[str, Pipeline] = {
        "dummy_baseline": Pipeline([("clf", DummyClassifier(strategy="most_frequent"))]),
        "knn": Pipeline([("scaler", StandardScaler()), ("clf", KNeighborsClassifier(n_neighbors=5, weights="distance"))]),
        "svm": Pipeline([("scaler", StandardScaler()), ("clf", SVC(kernel="rbf", C=1.5, gamma="scale", probability=True, random_state=seed))]),
        "random_forest": Pipeline([("scaler", StandardScaler()), ("clf", RandomForestClassifier(n_estimators=100, max_depth=10, random_state=seed))]),
    }

    report: Dict[str, Any] = {
        "feature_set": feature_set,
        "feature_dim": int(X_train.shape[1]),
        "split_used": split_used,
        "classes": classes,
        "models": {},
    }

    group_col = split_used if split_used in ("participant_id", "session_id") else None
    n_groups = int(df[group_col].astype(str).nunique()) if group_col else 0

    best_name = "random_forest"
    best_f1 = -1.0

    for name, pipe in candidates.items():
        pipe.fit(X_train, y_train)
        t0 = time.perf_counter()
        preds = pipe.predict(X_test)
        latency_ms = ((time.perf_counter() - t0) * 1000.0) / max(1, len(X_test))

        if hasattr(pipe, "predict_proba"):
            probs = pipe.predict_proba(X_test)
            max_probs = np.max(probs, axis=1)
        else:
            max_probs = np.ones(len(X_test), dtype=np.float32)

        rejected = max_probs < (0.0 if name == "dummy_baseline" else eval_conf_threshold)
        cm = confusion_matrix(y_test, preds, labels=classes)
        neutral_mask = y_test == "neutral"
        active_mask = ~neutral_mask

        false_alerts = int(np.sum(neutral_mask & (preds != "neutral") & ~rejected))
        missed = int(np.sum(active_mask & ((preds == "neutral") | rejected)))
        wrong_requests = int(np.sum(active_mask & (preds != "neutral") & (preds != y_test) & ~rejected))
        macro_f1 = float(f1_score(y_test, preds, average="macro", zero_division=0))

        cv_mean, cv_std = None, None
        if name != "dummy_baseline" and group_col and n_groups >= 2:
            gkf = GroupKFold(n_splits=min(5, n_groups))
            X_all = _build_matrix(df, feature_set)
            scores = cross_val_score(
                pipe, X_all, df["label"].to_numpy(),
                groups=df[group_col].astype(str),
                cv=gkf, scoring="f1_macro",
            )
            cv_mean, cv_std = float(np.mean(scores)), float(np.std(scores))

        report["models"][name] = {
            "accuracy": float(accuracy_score(y_test, preds)),
            "macro_precision": float(precision_score(y_test, preds, average="macro", zero_division=0)),
            "macro_recall": float(recall_score(y_test, preds, average="macro", zero_division=0)),
            "macro_f1": macro_f1,
            "cv_mean_macro_f1": cv_mean,
            "cv_std_macro_f1": cv_std,
            "false_alerts": false_alerts,
            "false_alert_rate": float(false_alerts / max(1, int(np.sum(neutral_mask)))),
            "missed_requests": missed,
            "missed_request_rate": float(missed / max(1, int(np.sum(active_mask)))),
            "wrong_requests": wrong_requests,
            "rejected_count": int(np.sum(rejected)),
            "prediction_latency_ms": float(latency_ms),
            "confusion_matrix": cm.tolist(),
        }

        if name != "dummy_baseline" and macro_f1 > best_f1:
            best_f1 = macro_f1
            best_name = name

    report["best_model"] = best_name
    joblib.dump({"pipeline": candidates[best_name], "metadata": report}, model_path)
    report["model_size_kb"] = float(model_path.stat().st_size / 1024.0)
    return report


if __name__ == "__main__":
    summary = train_and_evaluate()
    print(f"Feature Set: {summary['feature_set']} ({summary['feature_dim']}-D) | Split: {summary['split_used']}")
    print(f"Best model: {summary['best_model']} | Size: {summary['model_size_kb']:.1f} KB")
    for name, m in summary["models"].items():
        print(
            f"  {name:15s} | Acc={m['accuracy']:.3f} | F1={m['macro_f1']:.3f} "
            f"| FA={m['false_alerts']} | Missed={m['missed_requests']} | Wrong={m['wrong_requests']}"
        )
