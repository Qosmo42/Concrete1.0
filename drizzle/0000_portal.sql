CREATE TABLE IF NOT EXISTS users(id INTEGER PRIMARY KEY,identity TEXT UNIQUE,email TEXT,name TEXT,role TEXT,dob TEXT,review TEXT,profile TEXT DEFAULT '{}');
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS jobs(id INTEGER PRIMARY KEY AUTOINCREMENT,owner INTEGER REFERENCES users,body TEXT,closed INTEGER DEFAULT 0,hidden INTEGER DEFAULT 0);
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS applications(id INTEGER PRIMARY KEY,uid INTEGER REFERENCES users,job INTEGER REFERENCES jobs,body TEXT,status TEXT);
--> statement-breakpoint
CREATE UNIQUE INDEX IF NOT EXISTS active ON applications(uid,job) WHERE status!='Withdrawn';
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS saves(uid INTEGER REFERENCES users,job INTEGER REFERENCES jobs,PRIMARY KEY(uid,job));
--> statement-breakpoint
CREATE TABLE IF NOT EXISTS audit(id INTEGER PRIMARY KEY,actor INTEGER,action TEXT,target INTEGER,at TEXT);
