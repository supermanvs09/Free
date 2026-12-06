"""Fine-tune DistilBERT on the same train/test split as the classical models.

Runs on a CPU in roughly 20-40 minutes, or a few minutes on a free Google Colab GPU.
Usage:  python finetune_distilbert.py [--epochs 2]
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

import numpy as np
import torch
from datasets import Dataset
from transformers import (
    AutoModelForSequenceClassification,
    AutoTokenizer,
    Trainer,
    TrainingArguments,
)

from spam.data import DATA_DIR, SEED, get_split
from spam.metrics import classification_metrics, latency_ms

BASE_MODEL = "distilbert-base-uncased"
OUT_DIR, RESULTS_DIR = Path("models/distilbert"), Path("results")


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--epochs", type=float, default=2)
    parser.add_argument("--batch-size", type=int, default=16)
    args = parser.parse_args()

    train_df, test_df = get_split(DATA_DIR)
    tokenizer = AutoTokenizer.from_pretrained(BASE_MODEL)

    def to_dataset(df):
        ds = Dataset.from_pandas(df[["text", "label"]].rename(columns={"label": "labels"}), preserve_index=False)
        return ds.map(lambda b: tokenizer(b["text"], truncation=True, max_length=128), batched=True)

    train_ds, test_ds = to_dataset(train_df), to_dataset(test_df)
    model = AutoModelForSequenceClassification.from_pretrained(
        BASE_MODEL, num_labels=2, id2label={0: "ham", 1: "spam"}, label2id={"ham": 0, "spam": 1}
    )

    def compute_metrics(eval_pred):
        logits, labels = eval_pred
        return classification_metrics(labels, np.argmax(logits, axis=-1))

    trainer = Trainer(
        model=model,
        args=TrainingArguments(
            output_dir="models/distilbert-checkpoints",
            num_train_epochs=args.epochs,
            per_device_train_batch_size=args.batch_size,
            per_device_eval_batch_size=64,
            learning_rate=5e-5,
            weight_decay=0.01,
            eval_strategy="epoch",
            save_strategy="no",
            logging_steps=50,
            report_to="none",
            seed=SEED,
        ),
        train_dataset=train_ds,
        eval_dataset=test_ds,
        processing_class=tokenizer,
        compute_metrics=compute_metrics,
    )
    trainer.train()

    logits = trainer.predict(test_ds).predictions
    metrics = classification_metrics(test_df["label"].tolist(), np.argmax(logits, axis=-1))

    trainer.save_model(str(OUT_DIR))
    model = model.to("cpu").eval()  # latency is measured on CPU, like the classical models

    @torch.no_grad()
    def predict_one(text: str) -> int:
        enc = tokenizer(text, truncation=True, max_length=128, return_tensors="pt")
        return int(model(**enc).logits.argmax(-1))

    metrics["latency_ms"] = latency_ms(predict_one, test_df["text"])
    metrics["size_mb"] = round(sum(f.stat().st_size for f in OUT_DIR.rglob("*") if f.is_file()) / 1e6, 2)

    RESULTS_DIR.mkdir(exist_ok=True)
    (RESULTS_DIR / "distilbert.json").write_text(json.dumps({"distilbert": metrics}, indent=2))
    print("distilbert: " + ", ".join(f"{k}={v}" for k, v in metrics.items()))


if __name__ == "__main__":
    main()
