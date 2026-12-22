from app import store
from app.agent import transcript
from app.agent.client import text_block, tool_use_block
from app.db import init_db, make_engine, session_scope


def test_roundtrip(settings):
    engine = make_engine(settings.db_path)
    init_db(engine)
    with session_scope(engine) as s:
        t = store.create_task(s, "generic", {})
        assert transcript.load(s, t.id) == ([], [], None)
        content = transcript.serialize_content([text_block("hi"), tool_use_block("finish", {"summary": "s", "verdict": "none"}, id="toolu_a")])
        msgs = [{"role": "user", "content": "q"}, {"role": "assistant", "content": content}]
        transcript.save(s, t.id, msgs, pending_results=[{"type": "tool_result", "tool_use_id": "toolu_a", "content": "ok"}], pending_human=None)
    with session_scope(engine) as s:
        msgs2, pend, human = transcript.load(s, t.id)
        assert msgs2 == msgs and pend[0]["tool_use_id"] == "toolu_a" and human is None
        store.post_human_reply(s, store.get_task(s, t.id), "APPROVED")
        assert transcript.load(s, t.id)[2] == "APPROVED"
        transcript.save(s, t.id, msgs2, pending_results=[], pending_human=None)
        assert transcript.load(s, t.id) == (msgs, [], None)
