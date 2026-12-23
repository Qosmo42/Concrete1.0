"""Car Insurance Claim Prediction - Gradio front-end.
Run:  python app.py   (then open http://127.0.0.1:7860)"""
import json, os, joblib, numpy as np, pandas as pd, gradio as gr
from train_model import load_clean, NUM, CAT

HERE = os.path.dirname(os.path.abspath(__file__))
os.chdir(HERE)
if not os.path.exists("model.joblib"):
    from train_model import main; main()
B = joblib.load("model.joblib")
META = json.load(open("metrics.json"))
DF = load_clean()
TEAM = ["Muhammad Jawad Sabir", "Muhammad Shahid", "Abdullah Juraij"]
OPTS = {c: sorted(DF[c].dropna().unique().tolist()) for c in CAT}

def predict(model_name, age, kids, homekids, yoj, income, home_val, travtime, bluebook, tif,
            oldclaim, clmfreq, mvr, car_age, parent1, mstatus, gender, edu, occ, car_use,
            car_type, red, revoked, urban):
    row = dict(KIDSDRIV=kids, AGE=age, HOMEKIDS=homekids, YOJ=yoj, INCOME=income, HOME_VAL=home_val,
               TRAVTIME=travtime, BLUEBOOK=bluebook, TIF=tif, OLDCLAIM=oldclaim, CLM_FREQ=clmfreq,
               MVR_PTS=mvr, CAR_AGE=car_age, PARENT1=parent1, MSTATUS=mstatus, GENDER=gender,
               EDUCATION=edu, OCCUPATION=occ, CAR_USE=car_use, CAR_TYPE=car_type, RED_CAR=red,
               REVOKED=revoked, URBANICITY=urban)
    x = pd.get_dummies(pd.DataFrame([row]), columns=CAT).astype(float)
    x = x.reindex(columns=B["columns"], fill_value=0)
    p = float(B["models"][model_name].predict_proba(B["scaler"].transform(x))[0, 1])
    level = "HIGH RISK" if p >= 0.5 else "MEDIUM RISK" if p >= 0.3 else "LOW RISK"
    msg = f"### {level}\nEstimated claim probability: **{p*100:.1f}%** (model: {model_name})"
    return {"Claim": p, "No Claim": 1 - p}, msg

def results_table():
    r = pd.DataFrame(META["results"]).T.round(3).rename(columns={"ROC_AUC": "ROC-AUC"})
    return r.reset_index().rename(columns={"index": "Model"})

def results_long():
    t = results_table().melt("Model", var_name="Metric", value_name="Score")
    return t

def insights():
    d = DF.copy()
    d["Claim"] = d.CLAIM_FLAG.map({0: "No Claim", 1: "Claim"})
    by = d.groupby("URBANICITY").CLAIM_FLAG.mean().mul(100).round(1).reset_index()
    by.columns = ["Area type", "Claim rate %"]
    return by

CSS = """
.hero{background:linear-gradient(120deg,#0f3d5e,#1b7a8c 55%,#f2a65a);color:#fff;padding:26px 30px;border-radius:16px;
 animation:fade .9s ease both;margin-bottom:10px}
.hero h1{margin:0;font-size:2rem;color:#fff}.hero p{margin:6px 0 0;color:#eaf6f8}
.chip{display:inline-block;background:rgba(255,255,255,.18);padding:4px 12px;border-radius:20px;margin:8px 6px 0 0;
 font-size:.9rem;animation:rise .8s ease both}
.chip:nth-child(2){animation-delay:.15s}.chip:nth-child(3){animation-delay:.3s}.chip:nth-child(4){animation-delay:.45s}
@keyframes fade{from{opacity:0;transform:translateY(-12px)}to{opacity:1;transform:none}}
@keyframes rise{from{opacity:0;transform:translateY(10px)}to{opacity:1;transform:none}}
"""
HERO = f"""<div class='hero'><h1>🚗 Car Insurance Claim Prediction</h1>
<p>Machine Learning Lab · Instructor: <b>Mr. Farhan Sarwar</b></p>
{''.join(f"<span class='chip'>{n}</span>" for n in TEAM)}</div>"""

def build():
    with gr.Blocks(title="Car Insurance Claim Prediction") as demo:
        gr.HTML(HERO)
        with gr.Tabs():
            with gr.Tab("🔮 Predict Claim"):
                model = gr.Dropdown(list(B["models"]), value=B["best"], label="Model")
                with gr.Row():
                    with gr.Column():
                        gr.Markdown("**Driver**")
                        age = gr.Slider(16, 90, 42, step=1, label="Age")
                        gender = gr.Radio(OPTS["GENDER"], value="M", label="Gender")
                        mstatus = gr.Radio(OPTS["MSTATUS"], value="No", label="Married?")
                        parent1 = gr.Radio(OPTS["PARENT1"], value="No", label="Single parent?")
                        kids = gr.Slider(0, 4, 0, step=1, label="Kids driving")
                        homekids = gr.Slider(0, 5, 0, step=1, label="Kids at home")
                        edu = gr.Dropdown(OPTS["EDUCATION"], value="Bachelors", label="Education")
                        occ = gr.Dropdown(OPTS["OCCUPATION"], value="Clerical", label="Occupation")
                    with gr.Column():
                        gr.Markdown("**Finance & history**")
                        yoj = gr.Slider(0, 25, 10, step=1, label="Years on job")
                        income = gr.Number(55000, label="Income ($)")
                        home_val = gr.Number(150000, label="Home value ($)")
                        oldclaim = gr.Number(0, label="Old claims total ($)")
                        clmfreq = gr.Slider(0, 5, 0, step=1, label="Claims in last 5 yrs")
                        mvr = gr.Slider(0, 13, 1, step=1, label="Motor-vehicle record points")
                        revoked = gr.Radio(OPTS["REVOKED"], value="No", label="Licence revoked?")
                    with gr.Column():
                        gr.Markdown("**Car & area**")
                        car_type = gr.Dropdown(OPTS["CAR_TYPE"], value="SUV", label="Car type")
                        car_use = gr.Radio(OPTS["CAR_USE"], value="Private", label="Car use")
                        bluebook = gr.Number(15000, label="Car value ($)")
                        car_age = gr.Slider(0, 25, 8, step=1, label="Car age (yrs)")
                        red = gr.Radio(OPTS["RED_CAR"], value="no", label="Red car?")
                        tif = gr.Slider(1, 25, 5, step=1, label="Years with insurer")
                        travtime = gr.Slider(5, 100, 30, step=1, label="Commute (min)")
                        urban = gr.Dropdown(OPTS["URBANICITY"], value=OPTS["URBANICITY"][0], label="Area type")
                btn = gr.Button("Predict claim risk", variant="primary")
                with gr.Row():
                    lab = gr.Label(label="Probability", num_top_classes=2)
                    txt = gr.Markdown()
                btn.click(predict, [model, age, kids, homekids, yoj, income, home_val, travtime, bluebook, tif,
                                    oldclaim, clmfreq, mvr, car_age, parent1, mstatus, gender, edu, occ, car_use,
                                    car_type, red, revoked, urban], [lab, txt])
            with gr.Tab("📊 Model Comparison"):
                gr.Dataframe(results_table(), interactive=False)
                gr.BarPlot(results_long(), x="Model", y="Score", color="Metric", title="Metrics by model", height=380)
                gr.Markdown(f"Best model by ROC-AUC: **{META['best']}** · dataset rows: {META['n_rows']:,} · "
                            f"claim rate: {META['claim_rate']*100:.1f}%")
            with gr.Tab("🔎 Data Insights"):
                gr.BarPlot(insights(), x="Area type", y="Claim rate %", title="Claim rate by area type", height=320)
            with gr.Tab("🖼️ Notebook Charts"):
                gr.Gallery([f"assets/{f}" for f in ["class_balance.png", "correlation.png", "model_comparison.png",
                                                    "roc_curves.png", "confusion_matrices.png", "ann_training.png"]],
                           columns=3, height=520, label="Charts from the notebook")
            with gr.Tab("👥 Team"):
                gr.Markdown("| Member | Role |\n|---|---|\n"
                            "| **Muhammad Jawad Sabir** | Data cleaning, EDA and feature engineering |\n"
                            "| **Muhammad Shahid** | Model training, SMOTE and hyperparameter tuning |\n"
                            "| **Abdullah Juraij** | ANN, evaluation and Gradio front-end |\n\n"
                            "Instructor: **Mr. Farhan Sarwar**")
    return demo

if __name__ == "__main__":
    demo = build()
    try:
        demo.launch(css=CSS, theme=gr.themes.Soft(primary_hue="teal"))
    except TypeError:
        demo.launch()
