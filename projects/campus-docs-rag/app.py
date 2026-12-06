"""Streamlit UI: upload college PDFs, build the index, then chat with them."""
import os
from pathlib import Path

import streamlit as st

from rag.chain import answer_question
from rag.config import Settings, get_embeddings, get_llm
from rag.ingest import build_index, load_index, load_pdfs

UPLOAD_DIR = Path("data/uploads")

st.set_page_config(page_title="Campus Docs Assistant", page_icon="📚")
st.title("📚 Campus Docs Assistant")
st.caption("Ask questions about your syllabus, academic regulations and exam circulars.")

if not os.getenv("GOOGLE_API_KEY"):
    st.error("Set the GOOGLE_API_KEY environment variable (see .env.example) and restart.")
    st.stop()

settings = Settings()


@st.cache_resource
def embeddings():
    return get_embeddings(settings)


@st.cache_resource
def llm():
    return get_llm(settings)


with st.sidebar:
    st.header("Documents")
    files = st.file_uploader("Upload PDFs", type="pdf", accept_multiple_files=True)
    if st.button("Build index", disabled=not files):
        UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
        paths = []
        for f in files:
            path = UPLOAD_DIR / Path(f.name).name
            path.write_bytes(f.getbuffer())
            paths.append(path)
        with st.spinner("Reading and embedding documents..."):
            pages = load_pdfs(paths)
            store = build_index(pages, settings, embeddings())
        st.success(f"Indexed {len(paths)} files, {len(pages)} pages, {store._collection.count()} chunks.")

store = load_index(settings, embeddings())
if store._collection.count() == 0:
    st.info("Upload PDFs and click **Build index** to start.")
    st.stop()

st.session_state.setdefault("messages", [])
for msg in st.session_state.messages:
    with st.chat_message(msg["role"]):
        st.markdown(msg["content"])

if question := st.chat_input("e.g. What is the minimum attendance needed to write exams?"):
    st.session_state.messages.append({"role": "user", "content": question})
    with st.chat_message("user"):
        st.markdown(question)
    with st.chat_message("assistant"):
        with st.spinner("Searching documents..."):
            result = answer_question(question, store, llm(), k=settings.top_k)
        st.markdown(result["answer"])
        if result["sources"]:
            with st.expander("Sources"):
                for s in result["sources"]:
                    st.markdown(f"**[{s['n']}] {s['source']}, page {s['page']}**")
                    st.caption(s["snippet"] + "...")
    st.session_state.messages.append({"role": "assistant", "content": result["answer"]})
