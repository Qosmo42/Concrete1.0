CREATE TABLE events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  location TEXT NOT NULL,
  duration TEXT, -- JSON, or NULL when the host is not sure yet
  granularity TEXT NOT NULL CHECK (granularity IN ('day', 'parts')),
  dates TEXT NOT NULL, -- JSON array of the dates on offer, sorted and unique
  past_dates TEXT NOT NULL DEFAULT '[]', -- JSON array of dates the host has taken off offer
  final_slot TEXT,
  version INTEGER NOT NULL DEFAULT 1, -- goes up with every edit, so two edits cannot mix
  created_at TEXT NOT NULL
) STRICT;

CREATE TABLE participants (
  seq INTEGER PRIMARY KEY, -- the order people joined
  id TEXT NOT NULL UNIQUE,
  event_id TEXT NOT NULL REFERENCES events (id) ON DELETE CASCADE,
  name TEXT NOT NULL,
  name_key TEXT NOT NULL, -- the name as compared: see nameKey in worker/store.ts
  token_hash TEXT NOT NULL,
  is_host INTEGER NOT NULL CHECK (is_host IN (0, 1)),
  answers TEXT NOT NULL, -- JSON, including answers for dates since taken off offer
  UNIQUE (event_id, name_key)
) STRICT;

CREATE UNIQUE INDEX participants_one_host ON participants (event_id) WHERE is_host = 1;
