"""Shared evaluation so every model is compared on exactly the same numbers."""
from __future__ import annotations

import time
from typing import Callable, Sequence

from sklearn.metrics import accuracy_score, confusion_matrix, precision_recall_fscore_support


def classification_metrics(y_true: Sequence[int], y_pred: Sequence[int]) -> dict:
    precision, recall, f1, _ = precision_recall_fscore_support(
        y_true, y_pred, average="binary", pos_label=1, zero_division=0
    )
    tn, fp, fn, tp = confusion_matrix(y_true, y_pred, labels=[0, 1]).ravel()
    return {
        "accuracy": round(float(accuracy_score(y_true, y_pred)), 4),
        "precision": round(float(precision), 4),
        "recall": round(float(recall), 4),
        "f1": round(float(f1), 4),
        "false_positives": int(fp),  # real messages wrongly flagged as spam
        "false_negatives": int(fn),
        "test_size": len(y_true),
    }


def latency_ms(predict_one: Callable[[str], object], texts: Sequence[str], n: int = 200) -> float:
    """Average time to classify ONE message, as a user of the web app would experience it."""
    sample = list(texts)[:n]
    predict_one(sample[0])  # warm-up
    start = time.perf_counter()
    for t in sample:
        predict_one(t)
    return round(1000 * (time.perf_counter() - start) / len(sample), 3)
