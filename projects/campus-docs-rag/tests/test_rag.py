"""Offline tests: fake embeddings and a fake LLM, so no API key or model download is needed."""
from langchain_core.documents import Document
from langchain_core.embeddings import DeterministicFakeEmbedding
from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage

from rag.chain import NOT_FOUND, answer_question, format_context
from rag.config import Settings
from rag.ingest import build_index, split_documents


def make_settings(tmp_path):
    return Settings(chunk_size=200, chunk_overlap=20, persist_dir=str(tmp_path / "db"))


PAGES = [
    Document(page_content="Students need 75% attendance to be eligible for semester exams. " * 6,
             metadata={"source": "regulations.pdf", "page": 4}),
    Document(page_content="The Data Structures course covers stacks, queues, trees and graphs. " * 6,
             metadata={"source": "syllabus.pdf", "page": 12}),
]


def test_split_keeps_source_and_page(tmp_path):
    chunks = split_documents(PAGES, make_settings(tmp_path))
    assert len(chunks) > len(PAGES)
    assert all(c.metadata["source"] in {"regulations.pdf", "syllabus.pdf"} for c in chunks)
    assert all("start_index" in c.metadata for c in chunks)


def test_rebuild_does_not_duplicate(tmp_path):
    settings, emb = make_settings(tmp_path), DeterministicFakeEmbedding(size=64)
    first = build_index(PAGES, settings, emb)._collection.count()
    second = build_index(PAGES, settings, emb)._collection.count()
    assert first == second > 0


def test_answer_cites_retrieved_sources(tmp_path):
    store = build_index(PAGES, make_settings(tmp_path), DeterministicFakeEmbedding(size=64))
    llm = FakeMessagesListChatModel(responses=[AIMessage(content="You need 75% attendance [1].")])
    result = answer_question("What attendance is required?", store, llm, k=2)
    assert result["answer"] == "You need 75% attendance [1]."
    assert len(result["sources"]) == 2
    assert {s["source"] for s in result["sources"]} <= {"regulations.pdf", "syllabus.pdf"}


def test_empty_index_returns_not_found(tmp_path):
    store = build_index([], make_settings(tmp_path), DeterministicFakeEmbedding(size=64))
    llm = FakeMessagesListChatModel(responses=[AIMessage(content="should not be called")])
    assert answer_question("anything", store, llm)["answer"] == NOT_FOUND


def test_context_is_numbered_with_pages():
    ctx = format_context(PAGES)
    assert ctx.startswith("[1] (regulations.pdf, page 4)")
    assert "[2] (syllabus.pdf, page 12)" in ctx
