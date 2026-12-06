# Campus Docs RAG Assistant

Students lose time hunting through long PDFs for attendance rules, exam dates and syllabus
details. This app answers those questions in plain language and cites the exact file and page,
so every answer can be checked.

## How it works

1. **Load**: PDFs are read page by page with `pypdf`; each page keeps its file name and page number.
2. **Chunk**: `RecursiveCharacterTextSplitter` (800 characters, 120 overlap).
3. **Embed and store**: `all-MiniLM-L6-v2` Sentence Transformer embeddings in a persistent ChromaDB collection.
   Re-indexing resets the collection, so chunks are never duplicated.
4. **Retrieve and answer**: the top 4 chunks go into a numbered context; Gemini answers only from
   that context, cites `[1]`, `[2]` and replies "I couldn't find this in the uploaded documents" instead of guessing.

```
rag/config.py   settings, embedding + LLM factories
rag/ingest.py   PDF loading, chunking, ChromaDB indexing (also a CLI)
rag/chain.py    retrieval + grounded prompt + sources
app.py          Streamlit chat UI with upload and a sources panel
tests/          offline tests with fake embeddings and a fake LLM
```

## Run it

```bash
pip install -r requirements.txt
export GOOGLE_API_KEY=...          # free key: https://aistudio.google.com/apikey
streamlit run app.py               # upload PDFs in the sidebar, click "Build index"
# or index a folder from the command line:
python -m rag.ingest data/
```

Set `EMBEDDINGS=google` to use Gemini embeddings instead of the local model (no PyTorch needed).

## Tests

```bash
pytest -q
```
