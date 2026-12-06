"""Train TF-IDF + Naive Bayes and TF-IDF + Logistic Regression, evaluate, save models and results.

Usage:  python train_classical.py
"""
from __future__ import annotations

import json
from pathlib import Path

import joblib
from sklearn.feature_extraction.text import TfidfVectorizer
from sklearn.linear_model import LogisticRegression
from sklearn.naive_bayes import MultinomialNB
from sklearn.pipeline import Pipeline

from spam.data import DATA_DIR, clean_text, get_split
from spam.metrics import classification_metrics, latency_ms

MODELS_DIR, RESULTS_DIR = Path("models"), Path("results")


def make_models() -> dict[str, Pipeline]:
    def tfidf():
        return TfidfVectorizer(preprocessor=clean_text, ngram_range=(1, 2), sublinear_tf=True)

    return {
        "naive_bayes": Pipeline([("tfidf", tfidf()), ("clf", MultinomialNB(alpha=0.1))]),
        "logistic_regression": Pipeline(
            [("tfidf", tfidf()), ("clf", LogisticRegression(C=10, max_iter=2000))]
        ),
    }


def run(data_dir: Path = DATA_DIR, models_dir: Path = MODELS_DIR, results_dir: Path = RESULTS_DIR) -> dict:
    train, test = get_split(data_dir)
    models_dir.mkdir(parents=True, exist_ok=True)
    results_dir.mkdir(parents=True, exist_ok=True)

    results = {}
    for name, model in make_models().items():
        model.fit(train["text"], train["label"])
        path = models_dir / f"{name}.joblib"
        joblib.dump(model, path)
        results[name] = {
            **classification_metrics(test["label"], model.predict(test["text"])),
            "latency_ms": latency_ms(lambda t: model.predict([t]), test["text"]),
            "size_mb": round(path.stat().st_size / 1e6, 2),
        }
        print(f"{name:>20}: " + ", ".join(f"{k}={v}" for k, v in results[name].items()))

    best = max(results, key=lambda n: (results[n]["f1"], results[n]["precision"]))
    print(f"Best by F1: {best}")
    (results_dir / "classical.json").write_text(json.dumps(results, indent=2))
    return results


if __name__ == "__main__":
    run()
