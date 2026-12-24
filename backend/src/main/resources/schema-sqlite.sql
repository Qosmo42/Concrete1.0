PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS account (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT UNIQUE,
  password TEXT,
  location TEXT,
  role TEXT,
  token TEXT
);

CREATE TABLE IF NOT EXISTS account_saved_ids (
  account_id INTEGER NOT NULL,
  saved_ids TEXT NOT NULL,
  PRIMARY KEY (account_id, saved_ids),
  FOREIGN KEY (account_id) REFERENCES account(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS opportunity (
  id TEXT PRIMARY KEY,
  available_slots INTEGER NOT NULL,
  json TEXT
);

CREATE TABLE IF NOT EXISTS application (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  opportunity_id TEXT,
  status TEXT,
  note TEXT,
  applied_at TEXT,
  UNIQUE (user_id, opportunity_id),
  FOREIGN KEY (user_id) REFERENCES account(id) ON DELETE CASCADE,
  FOREIGN KEY (opportunity_id) REFERENCES opportunity(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS help_request (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  user_id INTEGER,
  title TEXT,
  category TEXT,
  location TEXT,
  urgency TEXT,
  status TEXT,
  requester_name TEXT,
  description TEXT,
  created_at TEXT,
  FOREIGN KEY (user_id) REFERENCES account(id) ON DELETE SET NULL
);

CREATE TABLE IF NOT EXISTS help_request_pledgers (
  help_request_id INTEGER NOT NULL,
  pledgers INTEGER NOT NULL,
  PRIMARY KEY (help_request_id, pledgers),
  FOREIGN KEY (help_request_id) REFERENCES help_request(id) ON DELETE CASCADE,
  FOREIGN KEY (pledgers) REFERENCES account(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS contact_message (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT,
  email TEXT,
  subject TEXT,
  message TEXT,
  created_at TEXT
);
