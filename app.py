"""Market Pulse Arabic analytics dashboard."""
from concurrent.futures import ThreadPoolExecutor
from hashlib import sha256
from html import escape
from io import BytesIO
import json
import os
from pathlib import Path
from queue import Empty, SimpleQueue
from time import perf_counter

import pandas as pd
import streamlit as st

from market_pulse.charts import sentiment_figure, topic_figure
from market_pulse.demo import DATA_DIR, demo_result, labeled_examples
from market_pulse.domain import SENTIMENTS, TOPICS, Result
from market_pulse.groq_client import DEFAULT_CLOUD_MODEL, MAX_CLOUD_COMMENTS, GroqClient, cloud_preview
from market_pulse.ingestion import InputError, excel_table, preferred_column
from market_pulse.kpis import MEASUREMENT_NOTE, MEASUREMENT_WINDOW, kpi_for_topic
from market_pulse.ollama_client import AnalysisError, DEFAULT_MODEL, OllamaClient
from market_pulse.pipeline import analyze
from market_pulse.progress import AGENTS, ProgressUpdate
from market_pulse.report import generate_pdf

ROOT = Path(__file__).resolve().parent
st.set_page_config(page_title="نبض السوق | Market Pulse", page_icon="📊", layout="wide")
st.html(f"<style>{(ROOT / 'assets/style.css').read_text(encoding='utf-8')}</style>")


def server_setting(name, default=""):
    if name in os.environ:
        return os.environ[name]
    try:
        return st.secrets.get(name, default)
    except FileNotFoundError:
        return default


CLOUD_ONLY = server_setting("MARKET_PULSE_MODE", "local") == "cloud"
GROQ_KEY = server_setting("GROQ_API_KEY")
GROQ_MODEL = server_setting("GROQ_MODEL", DEFAULT_CLOUD_MODEL)


def section(title: str, description: str = ""):
    st.html(f'<div class="mp-section">{escape(title)}</div>'
            f'<p class="mp-sub">{escape(description)}</p>')


def get_models():
    try:
        st.session_state.models = OllamaClient().models()
        st.session_state.connection = True
    except AnalysisError:
        st.session_state.models = []
        st.session_state.connection = False


def format_duration(seconds: float) -> str:
    minutes, seconds = divmod(int(seconds), 60)
    hours, minutes = divmod(minutes, 60)
    return f"{hours:02d}:{minutes:02d}:{seconds:02d}"


def run_with_progress(values, model, synthetic, *, cloud=False, confirmed=False):
    """Run inference off the UI thread while displaying real workflow progress."""
    updates = SimpleQueue()
    started = perf_counter()
    current = ProgressUpdate("جاري التحضير", "فحص اتصال النموذج السحابي" if cloud else "فحص اتصال النموذج المحلي", 0)
    agent = st.empty()
    bar = st.progress(0, text=f"{current.description} · 0%")
    elapsed = st.empty()
    previous = None

    def work():
        client = GroqClient(GROQ_KEY, model) if cloud else OllamaClient(model)
        return analyze(values, client, synthetic=synthetic, on_progress=updates.put,
                       cloud_confirmed=confirmed)

    with ThreadPoolExecutor(max_workers=1) as executor:
        future = executor.submit(work)
        while not future.done():
            try:
                current = updates.get(timeout=0.5)
                while not updates.empty():
                    current = updates.get_nowait()
            except Empty:
                pass
            if current != previous:
                retry_label = " • إعادة التحليل" if current.retry else ""
                agent.markdown(f"**{current.agent}**{retry_label}")
                bar.progress(current.percent, text=f"{current.description} · {current.percent}%")
                previous = current
            elapsed.caption(f"الوقت المنقضي · {format_duration(perf_counter() - started)}")
        result = future.result()
    agent.markdown("**اكتمل تحليل الوكلاء الأربعة**")
    bar.progress(100, text="اكتمل التحقق من النتائج والشواهد · 100%")
    elapsed.caption(f"مدة التحليل · {format_duration(result.elapsed_seconds or 0)}")
    return result


if "result" not in st.session_state:
    st.session_state.result = demo_result()
if not CLOUD_ONLY and "models" not in st.session_state:
    get_models()

st.html("""
<header class="mp-header">
  <div class="mp-brand"><div class="mp-icon" aria-hidden="true"><span></span><span></span><span></span></div>
  <div><b>نبض السوق</b><small>MARKET PULSE</small></div></div>
  <div class="mp-private"><span class="mp-dot"></span>""" + (
    "وضع سحابي · بيانات منزوعة الهوية" if CLOUD_ONLY else "معالجة محلية وسحابية" if GROQ_KEY else "معالجة محلية للبيانات"
) + """</div>
</header>
""")


def input_panel():
    with st.expander("إدخال التعليقات وبدء تحليل جديد", expanded=False, icon=":material/upload_file:"):
        cloud = CLOUD_ONLY
        if GROQ_KEY and not CLOUD_ONLY:
            cloud = st.radio("وضع التحليل", ["محلي (Ollama)", "سحابي (Groq)"], horizontal=True) == "سحابي (Groq)"
        if cloud:
            st.info("التحليل السحابي المجاني يستخدم Groq عبر الإنترنت. أدخل فقط تعليقات مجهولة الهوية أو اصطناعية. "
                    "احذف الأسماء والمعرّفات وعناوين الاتصال والمعلومات الشخصية قبل إرسالها إلى الموقع. "
                    f"الحد الأقصى {MAX_CLOUD_COMMENTS} تعليقاً صالحاً لكل تحليل. يعمل وضع Ollama دون الإنترنت من النسخة المحلية.")
            if not st.checkbox("أؤكد أن البيانات منزوعة الهوية قبل إدخالها إلى الموقع.", key="cloud_input_consent"):
                return
        else:
            st.caption("احذف الأسماء وأرقام الهواتف والعناوين قبل الإدخال. يعمل فحص الخصوصية محلياً.")
        source_col, model_col = st.columns([1.65, 1], gap="large")
        with source_col:
            mode = st.radio("طريقة الإدخال", ["إدخال يدوي", "رفع ملف Excel"], horizontal=True)
            values = []
            if mode == "إدخال يدوي":
                manual = st.text_area("تعليقات الزبائن", height=135,
                                      placeholder="في منه مقاس أكبر؟\nالتوصيل تأخر كثير\nالقماشة حلوة كتير",
                                      help="أدخل تعليقاً واحداً في كل سطر.")
                values = manual.splitlines()
            else:
                uploaded = st.file_uploader("ملف التعليقات (.xlsx)", type=["xlsx"])
                if uploaded is not None:
                    try:
                        table = excel_table(uploaded.getvalue(), uploaded.name)
                        column = st.selectbox("عمود التعليقات", list(table.columns),
                                              index=preferred_column(table.columns))
                        values = table[column].tolist()
                        st.caption(f"عدد الصفوف في الورقة الأولى: {len(values)}")
                    except InputError as exc:
                        st.error(str(exc))
                if cloud:
                    buffer = BytesIO()
                    reference = labeled_examples()
                    sample_rows = [row["comment"] for sentiment in ("positive", "neutral", "negative")
                                   for row in [item for item in reference if item["sentiment"] == sentiment][:4]]
                    pd.DataFrame({"التعليق": sample_rows}).to_excel(buffer, index=False)
                    sample = buffer.getvalue()
                else:
                    sample = (DATA_DIR / "sample_comments.xlsx").read_bytes()
                st.download_button("تنزيل ملف Excel تجريبي", sample, "market-pulse-cloud-sample.xlsx" if cloud else "market-pulse-sample.xlsx",
                                   mime="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
                                   icon=":material/download:")
        with model_col:
            confirmed = False
            if cloud:
                model = GROQ_MODEL if GROQ_KEY else None
                if model:
                    st.caption(f"النموذج السحابي · {GROQ_MODEL}")
                else:
                    st.warning("لم يُضبط مفتاح Groq في إعدادات الخادم السرية. العرض التجريبي متاح.")
                if values:
                    try:
                        preview, _ = cloud_preview(values, confirmed=True)
                        st.caption("راجع هذه التعليقات قبل إرسالها إلى Groq. لا يستطيع الحجب الآلي اكتشاف جميع البيانات الشخصية.")
                        st.dataframe(pd.DataFrame([row.model_dump() for row in preview]), hide_index=True, width="stretch")
                        digest = sha256(json.dumps([row.model_dump() for row in preview], ensure_ascii=False).encode()).hexdigest()
                        confirmed = st.checkbox("راجعت النصوص وأوافق على إرسالها إلى Groq.", key=f"cloud_preview_{digest}")
                    except InputError as exc:
                        st.warning(str(exc))
                start = st.button("بدء التحليل السحابي", type="primary", icon=":material/auto_awesome:",
                                  disabled=model is None or not confirmed, width="stretch")
            else:
                models = st.session_state.models
                preferred_model = os.environ.get("MARKET_PULSE_MODEL", DEFAULT_MODEL)
                if models:
                    st.success("Ollama متصل • نموذج محلي متاح", icon=":material/check_circle:")
                    if preferred_model not in models:
                        st.warning(f"النموذج المحدد غير مثبت محلياً: {preferred_model}. اختر نموذجاً متاحاً أو ثبّته.")
                    model = st.selectbox("النموذج المحلي", models,
                                         index=models.index(preferred_model) if preferred_model in models else None,
                                         placeholder="اختر نموذجاً محلياً")
                else:
                    model = None
                    st.warning("Ollama متصل بلا نموذج محلي." if st.session_state.connection
                               else "Ollama غير متصل على هذا الجهاز.")
                    st.caption("ثبّت Ollama والنموذج المقترح ثم حدّث الاتصال. التفاصيل في README.")
                if st.button("تحديث الاتصال", icon=":material/refresh:", width="stretch"):
                    get_models()
                    st.rerun()
                start = st.button("بدء التحليل المحلي", type="primary", icon=":material/auto_awesome:",
                                  disabled=model is None, width="stretch")
        if start:
            if not any(isinstance(value, str) and value.strip() for value in values):
                st.error("أدخل تعليقاً نصياً صالحاً أو اختر ملفاً يحتوي على تعليقات.")
            else:
                with st.status("تشغيل الوكلاء الأربعة", expanded=True) as status:
                    try:
                        reference = labeled_examples()
                        reference_texts = {row["comment"] for row in reference}
                        synthetic = bool(values) and all(isinstance(value, str) and value in reference_texts for value in values)
                        result = run_with_progress(values, model, synthetic, cloud=cloud, confirmed=confirmed)
                        st.session_state.result = result
                        st.session_state.analysis_error = None
                        status.update(label="اكتمل التحليل السحابي" if cloud else "اكتمل التحليل المحلي", state="complete")
                        st.rerun()
                    except (InputError, AnalysisError) as exc:
                        status.update(label="تعذر إكمال التحليل", state="error")
                        st.session_state.analysis_error = str(exc)
        if st.session_state.get("analysis_error"):
            st.error(st.session_state.analysis_error + " • تبقى آخر نتائج مكتملة مع مصدرها واضحاً.")


def kpis(result: Result):
    counts = result.sentiment_counts
    total = len(result.comments)
    cells = [
        ("التعليقات الصالحة", total, "ضمن العينة", "#102b42"),
        ("تعليقات إيجابية", counts["positive"], f"{counts['positive'] / total:.0%} من العينة", "#00866d"),
        ("تعليقات محايدة", counts["neutral"], f"{counts['neutral'] / total:.0%} من العينة", "#54798f"),
        ("تعليقات سلبية", counts["negative"], f"{counts['negative'] / total:.0%} من العينة", "#c4614b"),
    ]
    cards = "".join(
        f'<div class="mp-kpi"><div class="label">{label}</div><div class="number" style="color:{color}">{count}</div>'
        f'<div class="foot">{foot}</div></div>' for label, count, foot, color in cells
    )
    st.html(f'<div class="mp-kpis">{cards}</div>')
    if counts["ambiguous"]:
        st.warning(f"{counts['ambiguous']} تعليق بحاجة إلى مراجعة بشرية، مستبعد من إحصاءات الموضوعات.")


def charts(result: Result):
    sentiment_col, topics_col = st.columns([0.85, 1.15], gap="medium")
    with sentiment_col:
        with st.container(border=True):
            section("مؤشر الرضا", "توزيع المشاعر في العينة")
            st.plotly_chart(sentiment_figure(result), config={"displayModeBar": False}, width="stretch")
    with topics_col:
        with st.container(border=True):
            section("الاحتياجات والمشكلات المتكررة", "عدد التعليقات الفريدة الداعمة لكل موضوع")
            tabs = st.tabs(["الاحتياجات", "المواصفات", "المشكلات", "الفرص"])
            for tab, kind, color in zip(tabs, ("need", "details", "complaint", "opportunity"),
                                        ("#00866d", "#00866d", "#D87560", "#54798f")):
                with tab:
                    stats = (result.request_details if kind == "details"
                             else [stat for stat in result.topics if stat.kind == kind])
                    if stats:
                        st.plotly_chart(topic_figure(stats, color), config={"displayModeBar": False},
                                        width="stretch", key=f"chart_{kind}")
                    else:
                        st.info("لا توجد موضوعات مؤكدة في هذه الفئة.")
    st.caption("يمكن للتعليق الواحد دعم أكثر من موضوع. تُحسب كل فئة على حدة من التعليقات المصنّفة.")


def recommendations(result: Result):
    section("توصيات تسويقية", "إجراءات قابلة للتجربة مرتبطة مباشرة بالتعليقات الداعمة")
    st.caption(f"{MEASUREMENT_NOTE} {MEASUREMENT_WINDOW}")
    topic_stats = {stat.topic_id: stat for stat in result.topics}
    lookup = {row.id: row.text for row in result.comments}
    if not result.recommendations:
        st.info("لا توجد توصيات معتمدة. راجع التعليقات الملتبسة أو أدخل عينة إضافية.")
    for start in range(0, len(result.recommendations), 2):
        cols = st.columns(2, gap="medium")
        for col, item in zip(cols, result.recommendations[start:start + 2]):
            topic = topic_stats[item.topic_id]
            kpi = kpi_for_topic(item.topic_id)
            with col:
                with st.container(border=True):
                    st.html(f'<div class="mp-rec"><span class="evidence">{topic.count} تعليق داعم · {escape(topic.label)}</span>'
                            f'<h3>{escape(item.title)}</h3><p>{escape(item.action)}</p>'
                            f'<p>{escape(item.rationale)}</p><div class="mp-kpi-plan">'
                            f'<b>مؤشر الأداء المقترح · {escape(kpi.name)}</b>'
                            f'<p>{escape(kpi.formula)}</p>'
                            f'<small>الاتجاه: {escape(kpi.direction)} · المصدر: {escape(kpi.records)}</small>'
                            f'</div></div>')
                    with st.expander("عرض الشواهد ومعرّفات التعليقات"):
                        st.dataframe(pd.DataFrame(
                            [{"المعرّف": key, "التعليق المنزوع الهوية": lookup[key]}
                             for key in topic.evidence_ids]), hide_index=True, width="stretch")


def evidence_and_review(result: Result):
    section("الشواهد والتدقيق", "راجع التعليقات المصنفة وحالات التحقق قبل اتخاذ القرار")
    with st.expander("التعليقات المصنفة والشواهد", icon=":material/fact_check:"):
        topics = {stat.label: stat.evidence_ids for stat in result.topics}
        topics.update({f"مواصفة • {stat.label}": stat.evidence_ids for stat in result.request_details})
        selected = st.selectbox("تصفية حسب الموضوع", ["جميع التعليقات", *topics])
        sentiment = st.selectbox("تصفية حسب المشاعر", ["الكل", *SENTIMENTS.values()])
        lookup = {row.id: row for row in result.classifications}
        rows = []
        for comment in result.comments:
            if selected != "جميع التعليقات" and comment.id not in topics[selected]:
                continue
            item = lookup[comment.id]
            state = SENTIMENTS["ambiguous" if comment.id in result.review else item.sentiment]
            if sentiment != "الكل" and state != sentiment:
                continue
            rows.append({"المعرّف": comment.id, "التعليق المنزوع الهوية": comment.text, "المشاعر": state,
                         "الموضوعات": "، ".join(TOPICS[key][0] for key in item.topics if key in TOPICS)
                         if comment.id not in result.review else "قيد المراجعة",
                         "المواصفات": "، ".join(item.requested_items) if comment.id not in result.review else "",
                         "التفسير": result.review.get(comment.id, item.reason)})
        st.dataframe(pd.DataFrame(rows, columns=["المعرّف", "التعليق المنزوع الهوية", "المشاعر",
                                                  "الموضوعات", "المواصفات", "التفسير"]),
                     hide_index=True, width="stretch")
    with st.expander("جودة البيانات ونتائج التحقق", icon=":material/shield:"):
        p = result.preparation
        st.write(f"المدخلات {p.received} • الصالحة {p.retained} • الفارغة {p.empty} • "
                 f"غير الصالحة {p.invalid} • التكرارات {p.duplicates} • حجب الخصوصية {p.redacted}")
        if result.source == "demo":
            st.caption("هذه تصنيفات مرجعية يدوية. لم تُشغّل الوكلاء في العرض التجريبي.")
        else:
            st.write(f"{'النموذج السحابي' if result.source == 'groq' else 'النموذج المحلي'}: {result.model} | عدد مرات إعادة التحليل: {result.retries}")
            if result.elapsed_seconds is not None:
                st.caption(f"مدة التحليل الكلية · {format_duration(result.elapsed_seconds)}")
                st.caption(" • ".join(f"{AGENTS[key]} {format_duration(seconds)}"
                                      for key, seconds in result.agent_seconds.items()))
        if result.review or result.suspended:
            st.warning("الحالات والتوصيات التالية معلقة حتى المراجعة البشرية.")
            for key, reason in result.review.items():
                st.text(f"{key} · {reason}")
            for key, reason in result.suspended.items():
                st.text(f"{TOPICS[key][0]} · {reason}")
        elif result.source != "demo":
            st.success("لم تبق حالات متعارضة بعد التحقق.")


result = st.session_state.result
demo = result.source == "demo"
provider = "Groq" if result.source == "groq" else "Ollama"
badge = ("عرض تجريبي · بيانات اصطناعية" if demo else
         f"تحليل فعلي · {provider} · عينة اصطناعية" if result.synthetic else f"تحليل فعلي · {provider}")
st.html(f'<div class="mp-title"><div><h1>تحليل تعليقات المتجر</h1>'
        f'<p>رؤية أوضح لآراء الزبائن والاحتياجات والفرص التسويقية</p></div>'
        f'<span class="mp-pill {"demo" if result.synthetic else ""}">{badge}</span></div>')

if demo:
    st.html('<div class="mp-demo-note"><b>بيانات العرض</b><span>100 تعليق اصطناعي بتصنيفات وتوصيات مرجعية يدوية. '
            'ابدأ تحليلاً جديداً لاستخدام نموذج الذكاء الاصطناعي.</span></div>')
elif result.synthetic:
    st.html(f'<div class="mp-demo-note"><b>عينة اصطناعية</b><span>النتائج ناتجة عن تشغيل نموذج {provider} فعلياً '
            'على بيانات العرض التجريبية.</span></div>')

actions, downloads = st.columns([3, 1], gap="medium")
with actions:
    input_panel()
with downloads:
    try:
        if st.session_state.get("pdf_result") is not result:
            st.session_state.pdf_bytes = generate_pdf(result)
            st.session_state.pdf_result = result
        st.download_button("تنزيل تقرير PDF", st.session_state.pdf_bytes,
                           "market-pulse-demo.pdf" if demo else "market-pulse-report.pdf",
                           mime="application/pdf", icon=":material/download:", type="primary", width="stretch")
    except (RuntimeError, OSError, ValueError):
        st.warning("تعذر إعداد التقرير. تحقق من توفر خط عربي على الجهاز.")
    if not demo and st.button("عرض البيانات التجريبية", icon=":material/preview:", width="stretch"):
        st.session_state.result = demo_result()
        st.session_state.analysis_error = None
        st.rerun()

kpis(result)
charts(result)
recommendations(result)
evidence_and_review(result)
st.html('<div class="mp-footer"><span>نبض السوق · جامعة القدس المفتوحة · التسويق الرقمي</span>'
        '<span>تصف النتائج العينة المدخلة فقط. القرار النهائي لصاحب المتجر.</span></div>')
