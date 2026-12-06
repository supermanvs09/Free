"""Download the UCI SMS Spam Collection and create one fixed train/test split for every model."""
from __future__ import annotations

import csv
import io
import re
import urllib.request
import zipfile
from pathlib import Path

import pandas as pd
from sklearn.feature_extraction.text import ENGLISH_STOP_WORDS
from sklearn.model_selection import train_test_split

DATA_DIR = Path("data")
DATA_URL = "https://archive.ics.uci.edu/static/public/228/sms+spam+collection.zip"
RAW_NAME = "SMSSpamCollection"
SEED = 42


def download(data_dir: Path = DATA_DIR) -> Path:
    raw = data_dir / RAW_NAME
    if not raw.exists():
        data_dir.mkdir(parents=True, exist_ok=True)
        print(f"Downloading {DATA_URL} ...")
        with urllib.request.urlopen(DATA_URL, timeout=60) as resp:
            zipfile.ZipFile(io.BytesIO(resp.read())).extract(RAW_NAME, data_dir)
    return raw


def load_raw(path: Path) -> pd.DataFrame:
    # Tab-separated "label<TAB>text". QUOTE_NONE matters: many messages contain stray quotes.
    df = pd.read_csv(path, sep="\t", header=None, names=["label", "text"], quoting=csv.QUOTE_NONE)
    df["label"] = (df["label"] == "spam").astype(int)
    return df.drop_duplicates(subset="text").reset_index(drop=True)


def get_split(data_dir: Path = DATA_DIR, test_size: float = 0.2) -> tuple[pd.DataFrame, pd.DataFrame]:
    """Stratified split, saved to CSV so the classical models and DistilBERT see the same test set."""
    train_csv, test_csv = data_dir / "train.csv", data_dir / "test.csv"
    if train_csv.exists() and test_csv.exists():
        return pd.read_csv(train_csv, keep_default_na=False), pd.read_csv(test_csv, keep_default_na=False)
    df = load_raw(download(data_dir))
    train, test = train_test_split(df, test_size=test_size, stratify=df["label"], random_state=SEED)
    train.to_csv(train_csv, index=False)
    test.to_csv(test_csv, index=False)
    return train.reset_index(drop=True), test.reset_index(drop=True)


_NON_WORD = re.compile(r"[^a-z0-9£$€]+")


def clean_text(text: str) -> str:
    """Lower-case, strip punctuation, drop English stopwords. Keeps currency signs: a strong spam signal."""
    tokens = _NON_WORD.sub(" ", text.lower()).split()
    return " ".join(t for t in tokens if t not in ENGLISH_STOP_WORDS)
