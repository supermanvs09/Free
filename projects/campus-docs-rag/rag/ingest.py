"""Load PDFs, split them into chunks and store their embeddings in ChromaDB.

Usage:  python -m rag.ingest data/
"""
from __future__ import annotations

import argparse
from pathlib import Path

from langchain_chroma import Chroma
from langchain_core.documents import Document
from langchain_text_splitters import RecursiveCharacterTextSplitter

from .config import Settings, get_embeddings


def load_pdfs(paths: list[Path]) -> list[Document]:
    """One Document per page, tagged with the file name and a 1-based page number."""
    from pypdf import PdfReader

    pages: list[Document] = []
    for path in paths:
        for number, page in enumerate(PdfReader(path).pages, start=1):
            text = (page.extract_text() or "").strip()
            if not text:  # scanned pages with no text layer
                continue
            pages.append(Document(page_content=text, metadata={"source": path.name, "page": number}))
    return pages


def split_documents(docs: list[Document], settings: Settings) -> list[Document]:
    splitter = RecursiveCharacterTextSplitter(
        chunk_size=settings.chunk_size,
        chunk_overlap=settings.chunk_overlap,
        add_start_index=True,
    )
    return splitter.split_documents(docs)


def build_index(docs: list[Document], settings: Settings, embeddings=None) -> Chroma:
    """Rebuild the collection from scratch so re-ingesting never duplicates chunks."""
    embeddings = embeddings or get_embeddings(settings)
    store = Chroma(
        collection_name=settings.collection,
        embedding_function=embeddings,
        persist_directory=settings.persist_dir,
    )
    store.reset_collection()
    chunks = split_documents(docs, settings)
    if chunks:
        store.add_documents(chunks)
    return store


def load_index(settings: Settings, embeddings=None) -> Chroma:
    return Chroma(
        collection_name=settings.collection,
        embedding_function=embeddings or get_embeddings(settings),
        persist_directory=settings.persist_dir,
    )


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("folder", type=Path, help="Folder containing PDF files")
    args = parser.parse_args()

    pdfs = sorted(args.folder.glob("*.pdf"))
    if not pdfs:
        raise SystemExit(f"No PDF files found in {args.folder}")
    settings = Settings()
    pages = load_pdfs(pdfs)
    store = build_index(pages, settings)
    print(f"Indexed {len(pdfs)} PDFs, {len(pages)} pages, {store._collection.count()} chunks.")


if __name__ == "__main__":
    main()
