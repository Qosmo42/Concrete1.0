import streamlit as st
import os
import requests
from google import genai
from google.genai import types
from gtts import gTTS
from io import BytesIO
from supabase import create_client

# =====================================
# PAGE CONFIG
# =====================================

st.set_page_config(
    page_title="Student Assistant AI",
    page_icon="🎓",
    layout="wide",
    initial_sidebar_state="expanded"
)

# =====================================
# SECRETS AND CONNECTIONS
# =====================================

API_KEY = st.secrets.get("GEMINI_API_KEY", os.getenv("GEMINI_API_KEY", ""))
SUPABASE_URL = st.secrets.get("SUPABASE_URL", "")
SUPABASE_KEY = st.secrets.get("SUPABASE_KEY", "")

MODEL = "gemini-3.8-flash"

if not API_KEY:
    st.error("Gemini API key missing. Check Streamlit Secrets.")
    st.stop()

if not SUPABASE_URL or not SUPABASE_KEY:
    st.error("Supabase URL or Publishable Key missing. Check Streamlit Secrets.")
    st.stop()

try:
    client = genai.Client(api_key=API_KEY)

    if "supabase_client" not in st.session_state:
        st.session_state.supabase_client = create_client(
            SUPABASE_URL, SUPABASE_KEY
        )

    sb = st.session_state.supabase_client

except Exception as e:
    st.error(f"Connection error: {e}")
    st.stop()

# =====================================
# SESSION STATE
# =====================================

defaults = {
    "user": None,
    "messages": [],
    "notes": "",
    "quiz": "",
    "study_tasks": [],
    "completed_tasks": []
}

for key, value in defaults.items():
    if key not in st.session_state:
        st.session_state[key] = value

# =====================================
# DESIGN
# =====================================

st.markdown("""
<style>
.stApp {
    background-color: #f5f7fc;
}
.block-container {
    padding-top: 2rem;
}
.main-title {
    text-align: center;
    color: #234b91;
    font-size: 38px;
    font-weight: 800;
}
.sub-title {
    text-align: center;
    color: #64748b;
    font-size: 16px;
}
div[data-testid="stSidebar"] {
    background-color: #edf2ff;
}
.stButton button {
    border-radius: 10px;
    font-weight: 600;
}
</style>
""", unsafe_allow_html=True)

# =====================================
# LOGIN AND SIGNUP
# =====================================

if st.session_state.user is None:

    st.markdown(
        '<div class="main-title">🎓 Student Assistant AI</div>',
        unsafe_allow_html=True
    )

    st.markdown(
        '<div class="sub-title">Your Smart Study Partner</div>',
        unsafe_allow_html=True
    )

    st.divider()

    st.subheader("🔐 Student Login / Signup")

    tab1, tab2 = st.tabs(["Login", "Create Account"])

    with tab1:
        with st.form("login_form"):
            email = st.text_input("Email")
            password = st.text_input("Password", type="password")
            login_button = st.form_submit_button(
                "Login", use_container_width=True
            )

        if login_button:
            try:
                result = sb.auth.sign_in_with_password({
                    "email": email,
                    "password": password
                })

                if result.user:
                    st.session_state.user = {
                        "id": result.user.id,
                        "email": result.user.email
                    }
                    st.success("Login successful!")
                    st.rerun()

            except Exception as e:
                st.error(f"Login failed: {e}")

    with tab2:
        with st.form("signup_form"):
            new_email = st.text_input("Enter Email")
            new_password = st.text_input(
                "Create Password", type="password"
            )
            confirm_password = st.text_input(
                "Confirm Password", type="password"
            )

            signup_button = st.form_submit_button(
                "Create Account", use_container_width=True
            )

        if signup_button:
            if not new_email or not new_password:
                st.warning("Please fill all fields.")

            elif new_password != confirm_password:
                st.error("Passwords do not match.")

            elif len(new_password) < 6:
                st.warning("Password must have at least 6 characters.")

            else:
                try:
                    result = sb.auth.sign_up({
                        "email": new_email,
                        "password": new_password
                    })

                    if result.session and result.user:
                        st.session_state.user = {
                            "id": result.user.id,
                            "email": result.user.email
                        }
                        st.success("Account created successfully!")
                        st.rerun()
                    else:
                        st.success(
                            "Account created! Please verify your email, "
                            "then login."
                        )

                except Exception as e:
                    st.error(f"Signup failed: {e}")

    st.info("Create an account or login to use Student Assistant AI.")
    st.stop()

# =====================================
# LOGGED IN USER
# =====================================

user_id = st.session_state.user["id"]

# =====================================
# HELPER FUNCTIONS
# =====================================

def ask_ai(prompt, attachments=None):
    contents = [prompt]

    if attachments:
        contents.extend(attachments)

    response = client.models.generate_content(
        model=MODEL,
        contents=contents
    )

    return response.text or "No answer generated. Please try again."


def make_voice(text, language):
    codes = {
        "English": "en",
        "Kannada": "kn",
        "Hindi": "hi"
    }

    audio = BytesIO()

    tts = gTTS(
        text=text,
        lang=codes[language]
    )

    tts.write_to_fp(audio)
    audio.seek(0)

    return audio


def save_to_database(subject, question, answer):
    try:
        sb.table("student_data").insert({
            "user_id": user_id,
            "subject": subject,
            "question": question,
            "answer": answer
        }).execute()
        return True
    except Exception as e:
        st.error(f"Database save error: {e}")
        return False


# =====================================
# SIDEBAR
# =====================================

with st.sidebar:

    st.title("🎓 Student Assistant AI")
    st.caption("Your Smart Study Partner")

    st.divider()

    st.write("👤 Logged in as")
    st.write(st.session_state.user["email"])

    if st.button("🚪 Logout", use_container_width=True):
        try:
            sb.auth.sign_out()
        except Exception:
            pass

        st.session_state.user = None
        st.session_state.messages = []
        st.rerun()

    st.divider()

    st.subheader("📚 Select Subject")

    subjects = [
        "General", "Python", "Java", "C Programming", "C++",
        "Data Structures", "Algorithms", "DBMS",
        "Computer Networks", "Operating Systems",
        "Software Engineering", "Mathematics",
        "Artificial Intelligence", "Machine Learning",
        "IoT", "Theory of Computation", "Web Development",
        "Cloud Computing", "Cyber Security", "Blockchain"
    ]

    subject = st.selectbox(
        "Choose or type any subject",
        subjects,
        accept_new_options=True
    )

    st.divider()

    st.subheader("📝 Answer Format")

    answer_format = st.selectbox(
        "Select answer style",
        [
            "Simple Explanation",
            "VTU 2 Marks",
            "VTU 5 Marks",
            "VTU 10 Marks",
            "Detailed Explanation",
            "Point-wise Answer"
        ]
    )

    st.divider()

    st.subheader("⚡ Features")

    page = st.radio(
        "Choose feature",
        [
            "AI Chat",
            "Study Notes Generator",
            "MCQ Quiz Generator",
            "Study Planner",
            "Progress Tracker",
            "Previous History"
        ],
        label_visibility="collapsed"
    )

    st.divider()

    st.write("💬 Total Questions:", len(st.session_state.messages) // 2)

    if st.button("🗑️ Clear Chat", use_container_width=True):
        st.session_state.messages = []
        st.rerun()


# =====================================
# MAIN HEADER
# =====================================

st.markdown(
    '<div class="main-title">🎓 Student Assistant AI</div>',
    unsafe_allow_html=True
)

st.markdown(
    '<div class="sub-title">Your Smart Study Partner | Learn Smarter</div>',
    unsafe_allow_html=True
)

st.divider()

language = st.selectbox(
    "🌐 Select Answer Language",
    ["English", "Kannada", "Hindi"]
)

st.divider()

# =====================================
# AI CHAT
# =====================================

if page == "AI Chat":

    st.subheader("💬 Ask Your Academic Questions")

    st.caption(f"Subject: {subject} | Format: {answer_format}")

    question = st.text_area(
        "Type your question",
        placeholder="Example: Explain Python with an example...",
        height=110
    )

    col1, col2 = st.columns(2)

    with col1:
        uploaded_image = st.file_uploader(
            "🖼️ Upload Image",
            type=["png", "jpg", "jpeg"],
            key="chat_image"
        )

    with col2:
        uploaded_pdf = st.file_uploader(
            "📄 Upload PDF",
            type=["pdf"],
            key="chat_pdf"
        )

    uploaded_audio = st.audio_input("🎤 Record your question")

    if st.button("🚀 Get Answer", use_container_width=True):

        if not question.strip() and not uploaded_image and not uploaded_pdf and not uploaded_audio:
            st.warning("Please enter a question or upload a file.")
            st.stop()

        prompt = f"""
You are Student Assistant AI, a helpful academic tutor.

Subject: {subject}
Answer language: {language}
Answer format: {answer_format}

Student question:
{question}

Instructions:
1. Explain in simple language.
2. Give examples wherever useful.
3. Use headings and points.
4. Follow VTU marks format when selected.
5. For 10 marks, provide a detailed answer.
6. Explain uploaded files if provided.
7. Support custom typed subjects.
"""

        attachments = []

        if uploaded_image:
            attachments.append(
                types.Part.from_bytes(
                    data=uploaded_image.getvalue(),
                    mime_type=uploaded_image.type
                )
            )

        if uploaded_pdf:
            attachments.append(
                types.Part.from_bytes(
                    data=uploaded_pdf.getvalue(),
                    mime_type="application/pdf"
                )
            )

        if uploaded_audio:
            attachments.append(
                types.Part.from_bytes(
                    data=uploaded_audio.getvalue(),
                    mime_type=uploaded_audio.type or "audio/wav"
                )
            )

        with st.spinner("🤖 Preparing your answer..."):

            try:
                answer = ask_ai(prompt, attachments)

                st.session_state.messages.append({
                    "role": "user",
                    "content": question or "Uploaded question"
                })

                st.session_state.messages.append({
                    "role": "assistant",
                    "content": answer
                })

                save_to_database(
                    str(subject),
                    question or "Uploaded question",
                    answer
                )

                st.success("Answer generated successfully!")

                st.subheader("📖 Your Answer")
                st.markdown(answer)

                st.download_button(
                    "⬇️ Download Answer",
                    data=answer,
                    file_name="student_answer.txt",
                    mime="text/plain"
                )

                try:
                    audio = make_voice(answer, language)
                    st.audio(audio, format="audio/mp3")
                except Exception as e:
                    st.info(f"Voice unavailable: {e}")

            except Exception as e:
                st.error("Could not generate answer.")
                st.code(str(e))

    if st.session_state.messages:
        st.divider()
        st.subheader("🕘 Previous Chat")

        for msg in st.session_state.messages:
            with st.chat_message(msg["role"]):
                st.markdown(msg["content"])


# =====================================
# STUDY NOTES GENERATOR
# =====================================

elif page == "Study Notes Generator":

    st.subheader("📚 AI Study Notes Generator")

    topic = st.text_input(
        "Enter topic",
        placeholder="Example: Python Functions"
    )

    note_type = st.selectbox(
        "Notes Type",
        [
            "Short Notes",
            "Detailed Notes",
            "VTU Exam Notes",
            "Important Points",
            "Last Minute Revision"
        ]
    )

    if st.button("✨ Generate Notes", use_container_width=True):

        if not topic.strip():
            st.warning("Enter a topic.")
        else:

            prompt = f"""
Create academic study notes.

Subject: {subject}
Topic: {topic}
Language: {language}
Notes type: {note_type}

Include:
1. Introduction
2. Important concepts
3. Definitions
4. Examples
5. Key points
6. Conclusion

Use simple language.
"""

            with st.spinner("Creating notes..."):

                try:
                    notes = ask_ai(prompt)
                    st.session_state.notes = notes

                    save_to_database(
                        str(subject),
                        f"Study Notes: {topic}",
                        notes
                    )

                    st.success("Notes generated!")
                    st.markdown(notes)

                except Exception as e:
                    st.error(str(e))

    if st.session_state.notes:
        st.download_button(
            "⬇️ Download Notes",
            data=st.session_state.notes,
            file_name="study_notes.txt",
            mime="text/plain"
        )


# =====================================
# MCQ QUIZ GENERATOR
# =====================================

elif page == "MCQ Quiz Generator":

    st.subheader("🧠 MCQ Quiz Generator")

    quiz_topic = st.text_input(
        "Enter quiz topic",
        placeholder="Example: DBMS Normalization"
    )

    number = st.selectbox(
        "Number of Questions",
        [5, 10, 15, 20]
    )

    difficulty = st.selectbox(
        "Difficulty",
        ["Easy", "Medium", "Hard"]
    )

    if st.button("🎯 Generate Quiz", use_container_width=True):

        if not quiz_topic.strip():
            st.warning("Enter a topic.")
        else:

            prompt = f"""
Create {number} multiple choice questions.

Subject: {subject}
Topic: {quiz_topic}
Difficulty: {difficulty}
Language: {language}

For every question provide:
- Question
- Four options A, B, C, D
- Correct answer
- Short explanation

Make questions educational and accurate.
"""

            with st.spinner("Generating quiz..."):

                try:
                    quiz = ask_ai(prompt)
                    st.session_state.quiz = quiz

                    save_to_database(
                        str(subject),
                        f"MCQ Quiz: {quiz_topic}",
                        quiz
                    )

                    st.success("Quiz generated!")
                    st.markdown(quiz)

                except Exception as e:
                    st.error(str(e))

    if st.session_state.quiz:
        st.download_button(
            "⬇️ Download Quiz",
            data=st.session_state.quiz,
            file_name="student_quiz.txt",
            mime="text/plain"
        )


# =====================================
# STUDY PLANNER
# =====================================

elif page == "Study Planner":

    st.subheader("📅 Personal Study Planner")

    task = st.text_input(
        "Enter study task",
        placeholder="Example: Complete DBMS Module 2"
    )

    if st.button("➕ Add Task"):

        if task.strip():
            st.session_state.study_tasks.append(task.strip())
            st.success("Task added!")
        else:
            st.warning("Enter a task.")

    st.divider()
    st.subheader("📋 Your Study Tasks")

    for i, item in enumerate(st.session_state.study_tasks):

        done = st.checkbox(item, key=f"task_{i}")

        if done and item not in st.session_state.completed_tasks:
            st.session_state.completed_tasks.append(item)

        elif not done and item in st.session_state.completed_tasks:
            st.session_state.completed_tasks.remove(item)


# =====================================
# PROGRESS TRACKER
# =====================================

elif page == "Progress Tracker":

    st.subheader("📊 Learning Progress")

    total = len(st.session_state.study_tasks)
    completed = len(st.session_state.completed_tasks)
    pending = total - completed

    col1, col2, col3 = st.columns(3)

    col1.metric("Total Tasks", total)
    col2.metric("Completed", completed)
    col3.metric("Pending", pending)

    if total > 0:
        progress = completed / total
        st.progress(progress)
        st.write(f"Your progress: {int(progress * 100)}%")
    else:
        st.info("Add tasks in Study Planner to track progress.")


# =====================================
# PREVIOUS HISTORY
# =====================================

elif page == "Previous History":

    st.subheader("📚 Your Previous Questions & Answers")

    try:
        history = (
            sb.table("student_data")
            .select("created_at,subject,question,answer")
            .eq("user_id", user_id)
            .order("created_at", desc=True)
            .execute()
        )

        if history.data:
            for item in history.data:
                with st.expander(
                    f"📖 {item['subject']} - {item['question'][:70]}"
                ):
                    st.caption(f"Date: {item['created_at']}")
                    st.markdown("**Question:**")
                    st.write(item["question"])
                    st.markdown("**Answer:**")
                    st.markdown(item["answer"])
        else:
            st.info("No previous history found.")

    except Exception as e:
        st.error(f"Could not load history: {e}")


# =====================================
# FOOTER
# =====================================

st.divider()

st.markdown(
    "<center>🎓 Student Assistant AI | Smart Learning Made Simple</center>",
    unsafe_allow_html=True
)
