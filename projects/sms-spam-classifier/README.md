# SMS Spam Classifier: Classical ML vs. Transformers

Is a fine-tuned transformer worth it for SMS spam, compared with a TF-IDF baseline?
All models are trained and tested on **the same stratified 80/20 split** of the
[UCI SMS Spam Collection](https://archive.ics.uci.edu/dataset/228/sms+spam+collection)
(5,572 messages; exact duplicates are removed before splitting) and compared on accuracy,
precision, recall, F1, false positives, CPU latency per message and model size.

Precision and false positives matter most here: flagging a real message as spam is worse than missing one spam.

## Run it

```bash
pip install -r requirements.txt
python train_classical.py        # downloads the data, trains Naive Bayes + Logistic Regression
python finetune_distilbert.py    # fine-tunes DistilBERT (use a free Colab GPU for speed)
python compare.py                # writes results/RESULTS.md
streamlit run app.py             # pick a model, paste a message
```

## Results

Run the scripts above; `compare.py` writes the table to `results/RESULTS.md`.

## Tests

```bash
pytest -q    # synthetic data in the UCI format, no download needed
```
