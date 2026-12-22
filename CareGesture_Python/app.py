"""Streamlit entry point for the local macOS/Linux CareGesture Python prototype.

Run with: streamlit run app.py
"""

import joblib
import pandas as pd
import streamlit as st

from config import DATASET_PATH, GESTURE_CLASSES, MODEL_PATH
from modules.database_manager import DatabaseManager
from modules.model_training import train_and_evaluate
from modules.speech_output import speak

st.set_page_config(page_title="CareGesture", layout="wide")
db = DatabaseManager()

st.sidebar.title("CareGesture")
st.sidebar.caption("Internship prototype only. Not a medical device.")
page = st.sidebar.radio(
    "Navigation",
    ["Overview", "Caregiver Dashboard", "Dataset & Training", "Evaluation", "Request History"],
)

if page == "Overview":
    st.title("CareGesture — Patient Hand Gesture Communication")
    st.write(
        "Assistive communication prototype using MediaPipe Hands (21 landmarks), "
        "Scikit-learn (KNN, SVM, Random Forest), and SQLite persistence."
    )
    rows = db.list_requests()
    c1, c2, c3 = st.columns(3)
    c1.metric("Total Requests", len(rows))
    c2.metric("Pending", sum(1 for r in rows if r["status"] == "pending"))
    c3.metric("Model Saved", "Yes" if MODEL_PATH.exists() else "No")

elif page == "Caregiver Dashboard":
    st.title("Caregiver Dashboard")
    st.subheader("Manual Request Fallback")
    cols = st.columns(5)
    actionable = [k for k in GESTURE_CLASSES if k != "neutral"]
    for col, key in zip(cols, actionable):
        if col.button(GESTURE_CLASSES[key]["label"], use_container_width=True):
            db.add_request(key, source="manual", confidence=None)
            speak(GESTURE_CLASSES[key]["message"], enabled=False)
            st.rerun()

    st.divider()
    status_filter = st.selectbox("Filter status", ["all", "pending", "acknowledged"])
    reqs = db.list_requests(status=status_filter)
    for r in reqs:
        c_left, c_right = st.columns([4, 1])
        c_left.write(
            f"**{GESTURE_CLASSES.get(r['request_type'], {}).get('label', r['request_type'])}** "
            f"· {r['source']} · {r['status']} · {r['timestamp']}"
        )
        if r["status"] == "pending":
            if c_right.button("Acknowledge", key=f"ack_{r['id']}"):
                db.acknowledge_request(r["id"])
                st.rerun()

elif page == "Dataset & Training":
    st.title("Dataset & Model Training")
    if DATASET_PATH.exists():
        df = pd.read_csv(DATASET_PATH)
        st.write(f"Loaded {len(df)} samples from `{DATASET_PATH}`.")
        st.bar_chart(df["label"].value_counts())
        if st.button("Train & Compare KNN, SVM, Random Forest"):
            report = train_and_evaluate(DATASET_PATH, MODEL_PATH)
            st.success(f"Best model: {report['best_model']} (saved to {MODEL_PATH})")
            st.json(report["models"])
    else:
        st.info(
            f"Export a dataset CSV from the CareGesture web app and place it at `{DATASET_PATH}` "
            "to train and evaluate Python Scikit-learn models."
        )

elif page == "Evaluation":
    st.title("Model Evaluation")
    if MODEL_PATH.exists():
        bundle = joblib.load(MODEL_PATH)
        meta = bundle.get("metadata", {})
        st.write(f"Split strategy: **{meta.get('split_used', 'unknown')}**")
        st.write(f"Best model: **{meta.get('best_model', 'unknown')}**")
        st.dataframe(pd.DataFrame(meta.get("models", {})).T)
    else:
        st.info("Train a model first to inspect evaluation metrics.")

elif page == "Request History":
    st.title("Request History")
    rows = db.list_requests()
    if rows:
        st.dataframe(pd.DataFrame(rows), use_container_width=True)
    else:
        st.info("No requests logged yet.")
