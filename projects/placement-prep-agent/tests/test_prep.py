"""Offline tests: fake embeddings and a scripted fake chat model (no API key needed)."""
import json

from langchain_core.embeddings import DeterministicFakeEmbedding
from langchain_core.language_models.fake_chat_models import FakeMessagesListChatModel
from langchain_core.messages import AIMessage, ToolMessage

from prep.agent import PrepContext, build_agent, chat, load_bank
from prep.skills import extract_skills, skill_gap

RESUME = "Built a MERN app with React.js, Node.js and MongoDB. Python, SQL, Scikit-learn, Git."
JD = "Looking for Python, SQL, LangChain, RAG and Docker experience. React is a plus."


class ToolCallingFake(FakeMessagesListChatModel):
    def bind_tools(self, tools, **kwargs):
        return self


def test_extract_skills_handles_aliases_and_boundaries():
    assert extract_skills("React.js, node.js, scikit-learn") == {"React", "Node.js", "Scikit-learn"}
    assert "Java" not in extract_skills("JavaScript only")
    assert "C++" in extract_skills("Strong in C++ and STL")
    assert "RAG" not in extract_skills("drag and drop UI")


def test_skill_gap():
    gap = skill_gap(RESUME, JD)
    assert gap["matched"] == ["Python", "React", "SQL"]
    assert gap["missing"] == ["Docker", "LangChain", "RAG"]
    assert gap["match_score"] == 50


def test_question_bank_is_well_formed():
    bank = load_bank()
    assert len(bank) >= 40
    assert all(q["question"].endswith(("?", ".")) and q["key_points"] for q in bank)
    assert len({q["id"] for q in bank}) == len(bank)


def test_agent_calls_gap_tool_and_keeps_memory():
    model = ToolCallingFake(responses=[
        AIMessage(content="", tool_calls=[{"name": "analyze_skill_gap", "args": {}, "id": "c1"}]),
        AIMessage(content="You match 50%. Missing: Docker, LangChain, RAG."),
        AIMessage(content="", tool_calls=[{"name": "search_question_bank", "args": {"topic": "RAG"}, "id": "c2"}]),
        AIMessage(content="Q1: Explain how a RAG pipeline works."),
    ])
    agent = build_agent(model=model, embeddings=DeterministicFakeEmbedding(size=32))
    ctx = PrepContext(resume=RESUME, job_description=JD)

    assert "50%" in chat(agent, "How well do I fit?", ctx, "t1")
    assert chat(agent, "Start the interview", ctx, "t1").startswith("Q1")

    msgs = agent.get_state({"configurable": {"thread_id": "t1"}}).values["messages"]
    tool_outputs = [m for m in msgs if isinstance(m, ToolMessage)]
    assert json.loads(tool_outputs[0].content)["missing"] == ["Docker", "LangChain", "RAG"]
    questions = json.loads(tool_outputs[1].content)
    assert len(questions) == 3 and "key_points" in questions[0]
    assert sum(m.type == "human" for m in msgs) == 2  # both turns kept in one thread
