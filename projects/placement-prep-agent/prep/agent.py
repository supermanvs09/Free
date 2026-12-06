"""LangChain agent that runs the gap analysis and conducts mock interviews."""
from __future__ import annotations

import json
import os
from dataclasses import dataclass
from pathlib import Path

from langchain.agents import create_agent
from langchain.tools import ToolRuntime, tool
from langchain_core.documents import Document
from langchain_core.vectorstores import InMemoryVectorStore
from langgraph.checkpoint.memory import InMemorySaver

from .skills import skill_gap

BANK_PATH = Path(__file__).with_name("question_bank.json")

SYSTEM_PROMPT = """You are a friendly but demanding placement interviewer and career coach for \
Indian engineering students preparing for software and AI roles.

You have the candidate's resume and the target job description through your tools.
- To discuss fit or skill gaps, ALWAYS call analyze_skill_gap first and base your answer on it.
- To ask interview questions, call search_question_bank for the relevant skill and ask ONE \
question at a time. Prefer skills listed in the job description, especially missing ones.
- After the candidate answers, give short feedback: what was good, what was missing (compare \
with the key points from the question bank), and a score out of 10. Then ask the next question.
- Keep replies concise. Never invent facts about the candidate that are not in the resume."""


@dataclass
class PrepContext:
    resume: str
    job_description: str


def load_bank() -> list[dict]:
    return json.loads(BANK_PATH.read_text())


def build_question_index(embeddings, bank: list[dict] | None = None) -> InMemoryVectorStore:
    docs = [
        Document(page_content=f"{q['skill']}: {q['question']}", metadata=q)
        for q in (bank or load_bank())
    ]
    return InMemoryVectorStore.from_documents(docs, embeddings)


def make_tools(question_index: InMemoryVectorStore):
    @tool
    def analyze_skill_gap(runtime: ToolRuntime[PrepContext]) -> str:
        """Compare the candidate's resume with the job description. Returns the match score,
        matched skills, missing skills and extra skills as JSON."""
        ctx = runtime.context
        return json.dumps(skill_gap(ctx.resume, ctx.job_description))

    @tool
    def search_question_bank(topic: str, k: int = 3) -> str:
        """Find interview questions about a topic or skill (e.g. 'SQL joins', 'RAG', 'React').
        Returns questions with difficulty and the key points a good answer should cover."""
        hits = question_index.similarity_search(topic, k=max(1, min(k, 5)))
        return json.dumps(
            [
                {k_: h.metadata[k_] for k_ in ("skill", "difficulty", "question", "key_points")}
                for h in hits
            ]
        )

    return [analyze_skill_gap, search_question_bank]


def default_model():
    from langchain_google_genai import ChatGoogleGenerativeAI

    return ChatGoogleGenerativeAI(model=os.getenv("GEMINI_MODEL", "gemini-2.5-flash"), temperature=0.4)


def default_embeddings():
    from langchain_google_genai import GoogleGenerativeAIEmbeddings

    return GoogleGenerativeAIEmbeddings(model="models/gemini-embedding-001")


def build_agent(model=None, embeddings=None, checkpointer=None):
    """Returns a compiled agent. Conversation memory is kept per thread_id by the checkpointer."""
    index = build_question_index(embeddings or default_embeddings())
    return create_agent(
        model or default_model(),
        tools=make_tools(index),
        system_prompt=SYSTEM_PROMPT,
        context_schema=PrepContext,
        checkpointer=checkpointer or InMemorySaver(),
    )


def chat(agent, message: str, context: PrepContext, thread_id: str) -> str:
    result = agent.invoke(
        {"messages": [{"role": "user", "content": message}]},
        config={"configurable": {"thread_id": thread_id}},
        context=context,
    )
    return result["messages"][-1].text
