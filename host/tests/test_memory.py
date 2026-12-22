import sqlite3
from concurrent.futures import ThreadPoolExecutor
from contextlib import closing

import pytest

from phone_agent.memory.store import MemoryStore


@pytest.fixture
def store(tmp_path):
    with closing(MemoryStore(tmp_path)) as memory:
        yield memory


def test_wal_foreign_keys_and_persistent_default(tmp_path):
    with closing(MemoryStore(tmp_path)) as store:
        with closing(sqlite3.connect(tmp_path / "memory.db")) as db:
            assert db.execute("PRAGMA journal_mode").fetchone() == ("wal",)
        default = store.resolve_policy("app", "contact")
        assert (default.scope_type, default.scope_key) == ("global", "*")
        assert default.mode == "draft_approval"
        assert (default.min_reply_delay_s, default.max_reply_delay_s) == (3.0, 8.0)
        saved = store.set_policy("global", "*", "observe_only", instructions="只读")
        with pytest.raises(sqlite3.IntegrityError):
            store.add_step("missing", 1, "hash", "example", "[]", "[]")
    with closing(MemoryStore(tmp_path)) as reopened:
        assert reopened.list_policies() == [saved]


def test_contact_partial_update_and_bound_parameters(store):
    handle = "O'Brien'); DROP TABLE contacts; --"
    assert store.get_contact("app", handle) is None
    contact = store.upsert_contact("app", handle, notes="同事", style_hint="正式")
    assert contact.trust_level == "normal"
    updated = store.upsert_contact(
        "app", handle, display_name="小陈", trust_level="vip", style_hint=""
    )
    assert updated.id == contact.id
    assert (updated.notes, updated.style_hint, updated.trust_level) == (
        "同事",
        "",
        "vip",
    )
    assert store.get_contact("app", handle) == updated
    second = store.upsert_contact("other", handle)
    assert store.list_contacts() == [updated, second]
    assert store.delete_contact("app", handle) == updated
    assert store.list_contacts() == [second]


def test_history_is_scoped_and_returns_latest_in_chronological_order(store):
    store.log_message("app", "a", "a", "inbound", "old", 10)
    sent = store.log_message("app", "a", "me", "outbound", "hello", 15)
    received = store.log_message("app", "a", "a", "inbound", "你好", 15)
    store.log_message("other", "a", "a", "inbound", "other", 19)
    store.log_message("app", "b", "b", "inbound", "other", 29)
    assert store.recent_messages("app", "a", limit=2) == [sent, received]


def test_inbound_history_deduplicates_across_batches_beyond_recent_window(store):
    history = [("a", "message", ts) for ts in range(30)]
    assert store.record_incoming("app", "a", history + history) == len(history)
    assert store.record_incoming("app", "a", history) == 0
    assert store.record_incoming("other", "a", history) == len(history)
    assert store.record_incoming("app", "b", history) == len(history)
    assert len(store.recent_messages("app", "a", limit=100)) == len(history)


def test_landmarks_preserve_unspecified_fields_and_filter_by_package(store):
    link = "app://favorites?a=1&b=2"
    first = store.save_landmark("app", "收藏", deep_link=link)
    updated = store.save_landmark("app", "收藏", hint="菜单右侧")
    second = store.save_landmark("other", "收藏")
    assert updated.id == first.id
    assert updated.deep_link == link
    assert store.list_landmarks("app") == [updated]
    assert store.delete_landmark("app", "收藏") == updated
    assert store.list_landmarks() == [second]


def test_contact_policy_precedes_app_then_global_and_invalid_edits_roll_back(store):
    default = store.resolve_policy("app", "a")
    app = store.set_policy("app", "app", "observe_only")
    specific = store.set_policy("contact", "app:a", "autonomous", 4.5, 9.0, "简短")
    assert store.resolve_policy("app", "a") == specific
    assert store.resolve_policy("app", "b") == app
    assert store.resolve_policy("other", "a") == default
    updated = store.set_policy("contact", "app:a", "draft_approval")
    assert updated.id == specific.id
    assert (updated.min_reply_delay_s, updated.max_reply_delay_s) == (4.5, 9.0)
    assert updated.instructions == "简短"
    with pytest.raises(ValueError, match="must not exceed"):
        store.set_policy("contact", "app:a", "autonomous", min_reply_delay_s=30)
    assert store.resolve_policy("app", "a") == updated
    with pytest.raises(ValueError, match="package_name:handle"):
        store.set_policy("contact", "a", "autonomous")
    assert store.delete_policy("contact", "app:a") == updated
    assert store.resolve_policy("app", "a") == app
    with pytest.raises(ValueError):
        store.delete_policy("global", "*")


def test_task_journal_counts_orders_and_cascades_steps(store):
    run = store.create_run("查看日程", "cli")
    assert run.status == "queued"
    assert store.update_run(run.id, "running").finished_at is None
    second = store.add_step(run.id, 2, "hash2", "end", "[]", "[]")
    first = store.add_step(run.id, 1, "hash1", "start", '[{"name":"tap"}]', "[]")
    assert store.list_steps(run.id) == [first, second]
    assert store.get_run(run.id).steps_count == 2
    assert store.delete_step(second.id) == second
    assert store.get_run(run.id).steps_count == 1
    done = store.update_run(run.id, "completed", "已查看")
    assert done.finished_at is not None
    assert done.final_summary == "已查看"
    assert store.list_runs() == [done]
    assert store.delete_run(run.id) == done
    assert store.list_steps(run.id) == []
    with pytest.raises(KeyError):
        store.get_run(run.id)


def test_approval_state_machine_cannot_execute_or_reject_twice(store):
    run = store.create_run("reply", "watch")
    item = store.create_approval(
        run.id, "draft_reply", "张总", '{"text":"好的"}', "review", "app", "张总"
    )
    assert store.get_approval(item.id) == item
    assert item.resolved_at is None
    with pytest.raises(ValueError):
        store.resolve_approval(item.id, "executed")
    rejected = store.resolve_approval(item.id, "rejected")
    assert rejected.resolved_at is not None
    assert store.list_approvals("pending") == []
    with pytest.raises(ValueError):
        store.resolve_approval(item.id, "approved")
    assert store.delete_approval(item.id) == rejected
    with pytest.raises(KeyError):
        store.resolve_approval(item.id, "rejected")


def test_concurrent_approval_claims_have_a_single_winner(store):
    item = store.create_approval("run", "external_action", "Open", "{}", "Review")
    with ThreadPoolExecutor(max_workers=2) as pool:
        claims = [
            pool.submit(store.resolve_approval, item.id, "approved") for _ in range(2)
        ]
    winners = [future.result() for future in claims if future.exception() is None]
    assert len(winners) == 1
    assert winners[0].status == "approved"
    assert sum(isinstance(f.exception(), ValueError) for f in claims) == 1
    with pytest.raises(ValueError):
        store.resolve_approval(item.id, "rejected")
    executed = store.resolve_approval(item.id, "executed")
    assert store.list_approvals("executed") == [executed]
    with pytest.raises(ValueError):
        store.resolve_approval(item.id, "executed")
