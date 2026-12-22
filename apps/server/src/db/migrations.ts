/**
 * Ordered schema migrations. Never edit a shipped migration; append a new one.
 * The index + 1 is stored in `PRAGMA user_version`.
 */
export const MIGRATIONS: readonly string[] = [
  /* 1: initial schema */ `
  CREATE TABLE projects (
    id          TEXT PRIMARY KEY,
    key         TEXT NOT NULL UNIQUE,
    name        TEXT NOT NULL,
    description TEXT NOT NULL DEFAULT '',
    goal        TEXT NOT NULL DEFAULT '',
    color       TEXT NOT NULL,
    next_seq    INTEGER NOT NULL DEFAULT 1,
    created_at  TEXT NOT NULL,
    updated_at  TEXT NOT NULL,
    archived_at TEXT
  );

  CREATE TABLE items (
    id               TEXT PRIMARY KEY,
    project_id       TEXT NOT NULL REFERENCES projects(id),
    parent_id        TEXT REFERENCES items(id),
    seq              INTEGER NOT NULL,
    title            TEXT NOT NULL,
    status           TEXT NOT NULL CHECK (status IN ('none', 'todo', 'in_progress', 'done')),
    notes            TEXT NOT NULL DEFAULT '',
    position         REAL NOT NULL,
    created_at       TEXT NOT NULL,
    updated_at       TEXT NOT NULL,
    created_by       TEXT NOT NULL,
    updated_by       TEXT NOT NULL,
    deleted_at       TEXT,
    deleted_by_event INTEGER,
    UNIQUE (project_id, seq)
  );
  CREATE INDEX items_tree ON items (project_id, parent_id, position);

  CREATE TABLE events (
    id         INTEGER PRIMARY KEY AUTOINCREMENT,
    at         TEXT NOT NULL,
    actor      TEXT NOT NULL,
    type       TEXT NOT NULL,
    project_id TEXT NOT NULL REFERENCES projects(id),
    item_id    TEXT,
    summary    TEXT NOT NULL,
    payload    TEXT NOT NULL,
    undone_by  INTEGER
  );
  CREATE INDEX events_by_project ON events (project_id, id DESC);
  CREATE INDEX events_by_item ON events (item_id, id DESC);
  `,
];
