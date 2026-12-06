"""Deterministic skill extraction and gap analysis (no LLM, so results are repeatable)."""
from __future__ import annotations

import re

# canonical name -> aliases (lower-case). Single letters such as "C" or "R" are left out
# on purpose: they match too many unrelated words.
SKILLS: dict[str, list[str]] = {
    "Python": ["python"],
    "Java": ["java"],
    "JavaScript": ["javascript", "js", "es6"],
    "TypeScript": ["typescript"],
    "C++": ["c++", "cpp"],
    "SQL": ["sql"],
    "HTML/CSS": ["html", "css", "html5", "css3"],
    "React": ["react", "react.js", "reactjs"],
    "Node.js": ["node", "node.js", "nodejs"],
    "Express": ["express", "express.js"],
    "Flask": ["flask"],
    "FastAPI": ["fastapi"],
    "Django": ["django"],
    "REST APIs": ["rest api", "rest apis", "restful"],
    "MongoDB": ["mongodb", "mongo"],
    "MySQL": ["mysql"],
    "PostgreSQL": ["postgresql", "postgres"],
    "Git": ["git", "github"],
    "Docker": ["docker"],
    "Kubernetes": ["kubernetes", "k8s"],
    "AWS": ["aws", "amazon web services"],
    "GCP": ["gcp", "google cloud"],
    "Azure": ["azure"],
    "Linux": ["linux"],
    "Data Structures & Algorithms": ["data structures", "algorithms", "dsa"],
    "OOP": ["oop", "object-oriented", "object oriented"],
    "DBMS": ["dbms", "database management"],
    "Operating Systems": ["operating systems", "operating system"],
    "Computer Networks": ["computer networks", "networking"],
    "Machine Learning": ["machine learning", "ml"],
    "Deep Learning": ["deep learning"],
    "NLP": ["nlp", "natural language processing"],
    "Scikit-learn": ["scikit-learn", "sklearn"],
    "Pandas": ["pandas"],
    "NumPy": ["numpy"],
    "PyTorch": ["pytorch"],
    "TensorFlow": ["tensorflow"],
    "LLMs": ["llm", "llms", "large language model", "large language models"],
    "Generative AI": ["generative ai", "genai", "gen ai"],
    "RAG": ["rag", "retrieval-augmented generation", "retrieval augmented generation"],
    "LangChain": ["langchain"],
    "Prompt Engineering": ["prompt engineering"],
    "Vector Databases": ["vector database", "vector databases", "chromadb", "faiss", "pinecone"],
    "Hugging Face": ["hugging face", "huggingface", "transformers"],
    "Streamlit": ["streamlit"],
    "Testing": ["unit testing", "pytest", "jest", "testing"],
    "CI/CD": ["ci/cd", "continuous integration"],
}

_PATTERNS = {
    name: re.compile(
        r"(?<![\w+#.])(?:" + "|".join(re.escape(a) for a in sorted(aliases, key=len, reverse=True)) + r")(?![\w+#])",
        re.IGNORECASE,
    )
    for name, aliases in SKILLS.items()
}


def extract_skills(text: str) -> set[str]:
    return {name for name, pattern in _PATTERNS.items() if pattern.search(text)}


def skill_gap(resume: str, job_description: str) -> dict:
    have, need = extract_skills(resume), extract_skills(job_description)
    matched, missing = sorted(have & need), sorted(need - have)
    score = round(100 * len(matched) / len(need)) if need else 0
    return {
        "match_score": score,
        "matched": matched,
        "missing": missing,
        "extra": sorted(have - need),
    }
