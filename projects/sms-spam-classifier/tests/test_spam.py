"""Tests on a small synthetic file in the UCI format, so no download is needed."""
import json
import random

import train_classical
from compare import build_table
from spam.data import clean_text, get_split, load_raw
from spam.metrics import classification_metrics

HAM = ["Are we still meeting for lunch at {}?", "Can you send me the notes from class {}",
       "I'll be home by {} tonight", "Did you finish the assignment for {}", "Call me when you reach {}"]
SPAM = ["WINNER!! You won a £{} prize, call 0906 now to claim", "FREE entry to win ${} cash, text WIN to 80082",
        "URGENT: your mobile won {} bonus points, claim at www.prize.com", "Congratulations! Claim your free {} ringtone, reply YES"]


def write_fake_dataset(path, n=400):
    random.seed(0)
    lines = []
    for i in range(n):
        if i % 5 == 0:
            lines.append("spam\t" + random.choice(SPAM).format(i))
        else:
            lines.append('ham\t' + random.choice(HAM).format(i) + (' "quoted"' if i % 7 == 0 else ""))
    lines.append('ham\t"unbalanced quote at start')
    path.write_text("\n".join(lines) + "\n")


def test_load_raw_handles_quotes(tmp_path):
    raw = tmp_path / "SMSSpamCollection"
    write_fake_dataset(raw)
    df = load_raw(raw)
    assert len(df) == 401  # no lines swallowed by the stray quote
    assert set(df["label"]) == {0, 1}


def test_clean_text_keeps_currency_drops_stopwords():
    out = clean_text("You have WON £900!! Call NOW")
    assert "£900" in out and "won" in out and "you" not in out


def test_split_is_stratified_and_reused(tmp_path):
    write_fake_dataset(tmp_path / "SMSSpamCollection")
    train, test = get_split(tmp_path)
    assert abs(train["label"].mean() - test["label"].mean()) < 0.02
    train2, test2 = get_split(tmp_path)
    assert test2["text"].tolist() == test["text"].tolist()


def test_training_end_to_end(tmp_path):
    write_fake_dataset(tmp_path / "SMSSpamCollection")
    results = train_classical.run(tmp_path, tmp_path / "models", tmp_path / "results")
    assert set(results) == {"naive_bayes", "logistic_regression"}
    for m in results.values():
        assert m["accuracy"] > 0.95 and m["latency_ms"] > 0 and m["size_mb"] >= 0
    assert (tmp_path / "models" / "naive_bayes.joblib").exists()
    saved = json.loads((tmp_path / "results" / "classical.json").read_text())
    assert saved == results
    assert "| naive_bayes |" in build_table(tmp_path / "results")


def test_metrics_counts_false_positives():
    m = classification_metrics([0, 0, 1, 1], [1, 0, 1, 0])
    assert m["false_positives"] == 1 and m["false_negatives"] == 1
    assert m["precision"] == 0.5 and m["recall"] == 0.5 and m["accuracy"] == 0.5
