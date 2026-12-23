CREATE TABLE google_sessions (digest TEXT PRIMARY KEY, subject TEXT NOT NULL, email TEXT NOT NULL, expires INTEGER NOT NULL, authoritative INTEGER NOT NULL);
--> statement-breakpoint
CREATE INDEX google_sessions_expiry ON google_sessions(expires);
