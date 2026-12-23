"""Summarise long documents or web pages with the local model (map-reduce for long text)."""
from core import llm
from skills.files import read_text

CHUNK = 6000


def load_source(source, max_chars=60000):
    if (source or "").lower().startswith(("http://", "https://", "www.")):
        from skills.web import fetch_webpage
        res = fetch_webpage(source, max_chars=max_chars)
        return (res["output"], None) if res["success"] else (None, res["error"])
    return read_text(source, max_chars)


def summarize_document(source, focus=None):
    text, err = load_source(source)
    if err:
        return {"success": False, "error": err}
    aim = f" Focus on: {focus}." if focus else ""
    try:
        chunks = [text[i:i + CHUNK] for i in range(0, min(len(text), CHUNK * 10), CHUNK)]
        if len(chunks) == 1:
            out = llm.complete(f"Summarize this clearly: one short paragraph, then 3-6 key points.{aim}\n\n{chunks[0]}")
        else:
            parts = [llm.complete(f"Summarize this section in 4-6 bullet points.{aim}\n\n{c}") for c in chunks]
            out = llm.complete("Combine these section summaries into one clear summary: a short paragraph, "
                               f"then the key points.{aim}\n\n" + "\n\n".join(parts))
        return {"success": bool(out), "output": out, "topic": str(source)[:60]}
    except Exception as e:
        return {"success": False, "error": llm.friendly_error(e)}
