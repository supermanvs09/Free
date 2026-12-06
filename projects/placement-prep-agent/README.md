# AI Placement Prep Agent

Upload your resume and paste a job description. The app shows which required skills you have
and which are missing, then an AI interviewer asks questions one at a time, focused on the job's
skills, and scores each answer out of 10 against the key points a good answer should cover.

## How it works

- **Skill gap (no LLM)**: `prep/skills.py` matches 45+ skills and their aliases (e.g. `React.js`,
  `reactjs` → React) with word-boundary regexes, so the match score is repeatable and explainable.
- **Question bank**: 41 curated questions (DSA, DBMS, OS, networks, Python, SQL, web, ML, NLP,
  LLMs, RAG, behavioural), each with key points. Embedded into an in-memory vector store for semantic search.
- **Agent**: a LangChain `create_agent` with two tools:
  - `analyze_skill_gap` reads the resume and job description from the run context (`ToolRuntime`),
    so the model never has to copy long documents into tool arguments.
  - `search_question_bank` returns questions and key points for a topic.
- **Memory**: a LangGraph checkpointer keeps each interview's history per `thread_id`, enabling multi-turn mock interviews.

## Run it

```bash
pip install -r requirements.txt
export GOOGLE_API_KEY=...          # free key: https://aistudio.google.com/apikey
streamlit run app.py               # type "start" in the chat to begin
```

## Tests

```bash
pytest -q    # includes a scripted agent run that checks tool calls and memory
```
