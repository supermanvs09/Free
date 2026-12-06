"""Streamlit UI: paste a resume and job description, see the gap, then do a mock interview."""
import os
import uuid

import streamlit as st

from prep.agent import PrepContext, build_agent, chat
from prep.skills import skill_gap

st.set_page_config(page_title="Placement Prep Agent", page_icon="🎯", layout="wide")
st.title("🎯 AI Placement Prep Agent")

if not os.getenv("GOOGLE_API_KEY"):
    st.error("Set the GOOGLE_API_KEY environment variable (see .env.example) and restart.")
    st.stop()


@st.cache_resource
def agent():
    return build_agent()


def read_resume(upload) -> str:
    from pypdf import PdfReader

    return "\n".join(page.extract_text() or "" for page in PdfReader(upload).pages)


left, right = st.columns(2)
with left:
    upload = st.file_uploader("Resume (PDF)", type="pdf")
    resume = read_resume(upload) if upload else st.text_area("...or paste your resume", height=220)
with right:
    jd = st.text_area("Job description", height=290)

if not (resume.strip() and jd.strip()):
    st.info("Add your resume and a job description to begin.")
    st.stop()

gap = skill_gap(resume, jd)
st.subheader(f"Skill match: {gap['match_score']}%")
st.progress(gap["match_score"] / 100)
c1, c2, c3 = st.columns(3)
c1.markdown("**✅ Matched**\n\n" + ("\n".join(f"- {s}" for s in gap["matched"]) or "_none_"))
c2.markdown("**❌ Missing**\n\n" + ("\n".join(f"- {s}" for s in gap["missing"]) or "_none_"))
c3.markdown("**➕ Extra**\n\n" + ("\n".join(f"- {s}" for s in gap["extra"]) or "_none_"))

st.divider()
st.subheader("Mock interview")
st.session_state.setdefault("thread_id", str(uuid.uuid4()))
st.session_state.setdefault("messages", [])
context = PrepContext(resume=resume, job_description=jd)

if st.button("Reset interview"):
    st.session_state.thread_id, st.session_state.messages = str(uuid.uuid4()), []

for m in st.session_state.messages:
    with st.chat_message(m["role"]):
        st.markdown(m["content"])

prompt = st.chat_input("Answer, or type 'start' to begin the interview")
if prompt:
    if prompt.strip().lower() == "start":
        prompt = "Briefly summarise my fit for this job, then start the mock interview."
    st.session_state.messages.append({"role": "user", "content": prompt})
    with st.chat_message("user"):
        st.markdown(prompt)
    with st.chat_message("assistant"):
        with st.spinner("Thinking..."):
            reply = chat(agent(), prompt, context, st.session_state.thread_id)
        st.markdown(reply)
    st.session_state.messages.append({"role": "assistant", "content": reply})
