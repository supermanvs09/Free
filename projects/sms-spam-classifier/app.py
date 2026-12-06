"""Streamlit UI: paste a message, pick a trained model, see spam / not spam with confidence."""
from pathlib import Path

import joblib
import streamlit as st

MODELS_DIR = Path("models")
st.set_page_config(page_title="SMS Spam Classifier", page_icon="📩")
st.title("📩 SMS Spam Classifier")


@st.cache_resource
def load(name: str):
    if name == "distilbert":
        from transformers import pipeline

        return pipeline("text-classification", model=str(MODELS_DIR / "distilbert"))
    return joblib.load(MODELS_DIR / f"{name}.joblib")


def spam_probability(name: str, model, text: str) -> float:
    if name == "distilbert":
        out = model(text, truncation=True)[0]
        return out["score"] if out["label"] == "spam" else 1 - out["score"]
    return float(model.predict_proba([text])[0][1])


available = [p.stem for p in sorted(MODELS_DIR.glob("*.joblib"))]
if (MODELS_DIR / "distilbert" / "config.json").exists():
    available.append("distilbert")
if not available:
    st.warning("No trained models found. Run `python train_classical.py` first.")
    st.stop()

name = st.selectbox("Model", available, format_func=lambda n: n.replace("_", " ").title())
text = st.text_area("Message", placeholder="WINNER!! You have been selected for a £900 prize. Call now...")

if st.button("Classify", disabled=not text.strip()):
    p = spam_probability(name, load(name), text)
    if p >= 0.5:
        st.error(f"🚫 Spam ({p:.0%} confidence)")
    else:
        st.success(f"✅ Not spam ({1 - p:.0%} confidence)")
    st.progress(p, text=f"Spam probability: {p:.1%}")
