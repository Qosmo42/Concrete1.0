import streamlit as st
from reliefready import ui, rag, llm, db
from reliefready.ui import icon, esc, t

ui.inject_css()
S = st.session_state
ur = S.lang == "ur"
AVATAR = "assets/avatar.png"

mode = ("AI" if llm.available() else "Offline")
mode_chip = (f'<span style="padding:5px 10px;border-radius:999px;background:rgba(255,255,255,.1);font-size:12px;font-weight:600;color:#fff;'
             f'display:inline-flex;gap:5px;align-items:center">{icon("sparkles" if mode == "AI" else "book-open", 13, "#fff")}{mode}</span>')
st.markdown(f'''<div class="rr-header" style="padding:22px 18px">
<div style="display:flex;gap:12px;align-items:center">
<div class="rr-ico" style="width:44px;height:44px;background:{ui.ORANGE}">{icon("sparkles", 22, "#fff")}</div>
<div><div class="tt" style="font-size:18px">ReliefReady AI</div>
<div style="display:flex;gap:6px;align-items:center;font-size:12px;color:#94A3B8"><span style="width:7px;height:7px;border-radius:4px;background:{ui.GREEN}"></span>{t("official_sources")}</div></div></div>
<div style="display:flex;gap:8px;align-items:center">{mode_chip}{ui.sos_html()}</div></div>''', unsafe_allow_html=True)

SUGGEST_EN = ["What should be in my emergency kit?", "Flood water is entering my house. What should I do?",
              "How do I protect my family in a heatwave?", "What to do during an earthquake?"]
SUGGEST_UR = ["ایمرجنسی بیگ میں کیا رکھوں؟", "شدید گرمی میں بچوں کو کیسے محفوظ رکھوں؟", "زلزلے میں کیا کریں؟"]


def render_assistant(i, m):
    with st.chat_message("assistant", avatar=AVATAR):
        if m.get("emergency"):
            st.markdown(f'<a class="rr-danger" href="tel:1122">{icon("siren", 16, ui.RED)}'
                        f'{"جان کو خطرہ ہو تو ابھی 1122 پر کال کریں" if m.get("lang") == "ur" else "Danger to life? Call 1122 now"}</a>',
                        unsafe_allow_html=True)
        if m.get("note"):
            with st.container(key=f"rtl_n{i}"):
                st.markdown(f"_{m['note']}_")
        if m.get("lang") == "ur" and m.get("mode") != "offline":
            with st.container(key=f"rtl_{i}"):
                st.markdown(m["content"])
        else:
            st.markdown(m["content"])
        if m.get("sources"):
            src = " · ".join(esc(s["title"]) for s in m["sources"])
            st.markdown(f'<div class="rr-src">{icon("file-text", 14, ui.BLUE)}<span><b>{"ماخذ" if m.get("lang") == "ur" else "Source"}:</b> {src}</span></div>',
                        unsafe_allow_html=True)
        if m.get("passages"):
            with st.expander("📄  " + ("Read the source documents" if m.get("lang") != "ur" else "ماخذ دستاویزات پڑھیں")):
                for p in m["passages"]:
                    st.markdown(f"**{p['title']}** — _{p['section']}_  \n<span style='font-size:12px;color:{ui.SLATE}'>{esc(p['authority'])}</span>",
                                unsafe_allow_html=True)
                    st.markdown(p["text"])
                    st.divider()
        if m.get("qid"):
            fb = st.feedback("thumbs", key=f"fb_{m['qid']}")
            if fb is not None and m.get("rated") != fb:
                db.change(db.questions, m["qid"], rating=int(fb))
                m["rated"] = fb


if not S.messages:
    st.markdown(f'''<div class="rr-card" style="padding:18px;margin-top:6px">
    <div style="display:flex;gap:12px;align-items:center"><div class="rr-ico" style="width:42px;height:42px;background:#FFEDD5">{icon("shield-plus", 22, ui.ORANGE)}</div>
    <div><div class="rr-h" style="font-size:16px">{"Assalam-o-Alaikum! How can I help?" if not ur else "السلام علیکم! میں کیسے مدد کروں؟"}</div>
    <div class="rr-muted" style="font-size:13px">{"Ask in English or Urdu. I answer from official disaster guidance and show the source." if not ur else "اردو یا انگریزی میں سوال کریں۔ جواب سرکاری رہنمائی سے دیا جاتا ہے۔"}</div></div></div></div>''',
                unsafe_allow_html=True)
    st.markdown(f'<div class="rr-muted" style="font-size:12.5px;font-weight:600;margin:6px 0 4px;display:flex;gap:6px;align-items:center">'
                f'{icon("sparkles", 14, ui.ORANGE)}{"Try asking" if not ur else "یہ پوچھ کر دیکھیں"}</div>', unsafe_allow_html=True)
    with st.container(key="followups_start"):
        for j, fq in enumerate(SUGGEST_UR + SUGGEST_EN[:2] if ur else SUGGEST_EN):
            if st.button(fq, key=f"start_{j}"):
                S.pending_q = fq
                st.rerun()

for i, m in enumerate(S.messages):
    if m["role"] == "user":
        with st.chat_message("user"):
            if rag.is_urdu(m["content"]):
                with st.container(key=f"rtl_u{i}"):
                    st.markdown(m["content"])
            else:
                st.markdown(m["content"])
    else:
        render_assistant(i, m)

if S.messages and S.messages[-1]["role"] == "assistant" and S.messages[-1].get("followups"):
    last = S.messages[-1]
    st.markdown(f'<div class="rr-muted" style="font-size:12.5px;font-weight:600;margin:2px 0 4px 44px;display:flex;gap:6px;align-items:center">'
                f'{icon("sparkles", 14, ui.ORANGE)}{"Ask next" if last.get("lang") != "ur" else "اگلا سوال"}</div>', unsafe_allow_html=True)
    with st.container(key="followups"):
        for j, fq in enumerate(last["followups"]):
            if st.button(fq, key=f"fu_{len(S.messages)}_{j}"):
                S.pending_q = fq
                st.rerun()

if S.messages:
    c1, c2 = st.columns([1, 1])
    with c2:
        if st.button("Clear chat" if not ur else "چیٹ صاف کریں", use_container_width=True, key="clear_chat"):
            S.messages = []
            st.rerun()

prompt = st.chat_input(t("ask_placeholder"))
question = prompt or S.pop("pending_q", None)
if question:
    S.messages.append({"role": "user", "content": question})
    answer_lang = "ur" if rag.is_urdu(question) else "en"
    with st.spinner("Searching official guidance..." if answer_lang == "en" else "سرکاری رہنمائی تلاش ہو رہی ہے..."):
        hist = [{"role": m["role"], "content": m["content"]} for m in S.messages[:-1]]
        r = rag.answer(question, answer_lang, hist)
    S.messages.append({"role": "assistant", "content": r["text"], "sources": r["sources"], "emergency": r["emergency"],
                       "lang": answer_lang, "qid": r.get("qid"), "mode": r["mode"], "note": r.get("note"),
                       "passages": r.get("passages", []), "followups": r.get("followups", [])})
    if r.get("error") and llm.available():
        st.toast("AI service unavailable right now - showing official guidance directly.")
    st.rerun()

ui.bottom_nav("ask")
