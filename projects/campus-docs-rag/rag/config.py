"""Settings and factories for the embedding model and the LLM."""
from __future__ import annotations

import os
from dataclasses import dataclass, field


@dataclass
class Settings:
    chunk_size: int = 800
    chunk_overlap: int = 120
    top_k: int = 4
    persist_dir: str = "chroma_db"
    collection: str = "campus_docs"
    llm_model: str = field(default_factory=lambda: os.getenv("GEMINI_MODEL", "gemini-2.5-flash"))
    # "huggingface" runs a local Sentence Transformers model; "google" uses the Gemini embeddings API.
    embedding_backend: str = field(default_factory=lambda: os.getenv("EMBEDDINGS", "huggingface"))
    hf_model: str = "sentence-transformers/all-MiniLM-L6-v2"


def get_embeddings(settings: Settings):
    if settings.embedding_backend == "huggingface":
        from langchain_huggingface import HuggingFaceEmbeddings

        return HuggingFaceEmbeddings(
            model_name=settings.hf_model,
            encode_kwargs={"normalize_embeddings": True},
        )
    if settings.embedding_backend == "google":
        from langchain_google_genai import GoogleGenerativeAIEmbeddings

        return GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-001")
    raise ValueError(f"Unknown EMBEDDINGS backend: {settings.embedding_backend!r}")


def get_llm(settings: Settings):
    from langchain_google_genai import ChatGoogleGenerativeAI

    return ChatGoogleGenerativeAI(model=settings.llm_model, temperature=0.2)
