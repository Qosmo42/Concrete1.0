"""Persistent PhoneAgent schema. The global policy survives restarts."""

SCHEMA = """
PRAGMA journal_mode=WAL;
PRAGMA foreign_keys=ON;

CREATE TABLE IF NOT EXISTS contacts (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT NOT NULL,
    handle TEXT NOT NULL,
    display_name TEXT NOT NULL DEFAULT '',
    notes TEXT NOT NULL DEFAULT '',
    style_hint TEXT NOT NULL DEFAULT '',
    trust_level TEXT NOT NULL DEFAULT 'normal'
        CHECK(trust_level IN ('vip', 'normal', 'restricted')),
    updated_at INTEGER NOT NULL,
    UNIQUE(platform, handle)
);

CREATE TABLE IF NOT EXISTS conversation_log (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    platform TEXT NOT NULL,
    conversation_key TEXT NOT NULL,
    sender TEXT NOT NULL,
    direction TEXT NOT NULL CHECK(direction IN ('inbound', 'outbound')),
    body TEXT NOT NULL,
    timestamp_ms INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS conversation_history
    ON conversation_log(platform, conversation_key, timestamp_ms, id);

CREATE TABLE IF NOT EXISTS app_landmarks (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    package_name TEXT NOT NULL,
    name TEXT NOT NULL,
    deep_link TEXT NOT NULL DEFAULT '',
    hint TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL,
    UNIQUE(package_name, name)
);

CREATE TABLE IF NOT EXISTS policies (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    scope_type TEXT NOT NULL CHECK(scope_type IN ('global', 'app', 'contact')),
    scope_key TEXT NOT NULL,
    mode TEXT NOT NULL CHECK(mode IN ('observe_only', 'draft_approval', 'autonomous')),
    min_reply_delay_s REAL NOT NULL DEFAULT 3.0,
    max_reply_delay_s REAL NOT NULL DEFAULT 8.0,
    instructions TEXT NOT NULL DEFAULT '',
    updated_at INTEGER NOT NULL,
    UNIQUE(scope_type, scope_key)
);

CREATE TABLE IF NOT EXISTS approvals (
    id TEXT PRIMARY KEY,
    run_id TEXT NOT NULL,
    kind TEXT NOT NULL CHECK(kind IN ('draft_reply', 'safety_gate', 'external_action')),
    status TEXT NOT NULL
        CHECK(status IN ('pending', 'approved', 'rejected', 'executed')),
    platform TEXT NOT NULL DEFAULT '',
    conversation_key TEXT NOT NULL DEFAULT '',
    title TEXT NOT NULL,
    proposed_action_json TEXT NOT NULL,
    reason TEXT NOT NULL,
    created_at INTEGER NOT NULL,
    resolved_at INTEGER
);

CREATE TABLE IF NOT EXISTS task_runs (
    id TEXT PRIMARY KEY,
    source TEXT NOT NULL CHECK(source IN ('cli', 'web', 'mcp', 'watch')),
    goal TEXT NOT NULL,
    status TEXT NOT NULL CHECK(status IN (
        'queued', 'running', 'paused', 'awaiting_human',
        'completed', 'failed', 'cancelled'
    )),
    final_summary TEXT NOT NULL DEFAULT '',
    steps_count INTEGER NOT NULL DEFAULT 0,
    started_at INTEGER NOT NULL,
    finished_at INTEGER
);

CREATE TABLE IF NOT EXISTS task_steps (
    id INTEGER PRIMARY KEY AUTOINCREMENT,
    run_id TEXT NOT NULL REFERENCES task_runs(id) ON DELETE CASCADE,
    step_no INTEGER NOT NULL,
    tree_hash TEXT NOT NULL,
    reasoning TEXT NOT NULL,
    tool_calls_json TEXT NOT NULL,
    tool_results_json TEXT NOT NULL,
    created_at INTEGER NOT NULL
);
CREATE INDEX IF NOT EXISTS run_step ON task_steps(run_id, step_no);
"""
