# Projects

| Project | What it does | Stack |
|---|---|---|
| [campus-docs-rag](campus-docs-rag/) | Ask questions about college PDFs (syllabus, regulations, circulars) and get answers that cite the file and page | LangChain, ChromaDB, Sentence Transformers, Gemini, Streamlit |
| [placement-prep-agent](placement-prep-agent/) | Compares a resume with a job description, then runs a mock interview with feedback | LangChain agents, LangGraph memory, Gemini, Streamlit |
| [sms-spam-classifier](sms-spam-classifier/) | Classical ML (TF-IDF + Naive Bayes / Logistic Regression) vs. fine-tuned DistilBERT | Scikit-learn, Hugging Face Transformers, PyTorch, Streamlit |

Each folder has its own README, `requirements.txt` and offline tests (`pytest`), which need no API key.
The two LLM apps need a free Gemini API key from https://aistudio.google.com/apikey.
