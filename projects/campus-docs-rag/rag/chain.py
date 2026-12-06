"""Retrieve relevant chunks and ask the LLM to answer from them, with citations."""
from __future__ import annotations

from langchain_core.documents import Document
from langchain_core.prompts import ChatPromptTemplate

NOT_FOUND = "I couldn't find this in the uploaded documents."

PROMPT = ChatPromptTemplate.from_messages(
    [
        (
            "system",
            "You help college students understand official documents such as the syllabus, "
            "academic regulations and exam circulars. Answer ONLY from the numbered context "
            "below. Cite every fact with its source number in square brackets, like [1] or [2]. "
            "If the context does not contain the answer, reply exactly: \"" + NOT_FOUND + "\" "
            "Do not guess dates, marks or rules.\n\nContext:\n{context}",
        ),
        ("human", "{question}"),
    ]
)


def format_context(docs: list[Document]) -> str:
    return "\n\n".join(
        f"[{i}] ({d.metadata.get('source', '?')}, page {d.metadata.get('page', '?')})\n{d.page_content}"
        for i, d in enumerate(docs, start=1)
    )


def answer_question(question: str, vectorstore, llm, k: int = 4) -> dict:
    docs = vectorstore.similarity_search(question, k=k)
    if not docs:
        return {"answer": NOT_FOUND, "sources": []}

    reply = llm.invoke(PROMPT.format_messages(context=format_context(docs), question=question))
    sources = [
        {
            "n": i,
            "source": d.metadata.get("source", "?"),
            "page": d.metadata.get("page", "?"),
            "snippet": d.page_content[:300],
        }
        for i, d in enumerate(docs, start=1)
    ]
    return {"answer": reply.text if hasattr(reply, "text") else str(reply.content), "sources": sources}
