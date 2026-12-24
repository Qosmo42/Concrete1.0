-- LINE 活動行事曆平台 D1 資料表（冪等：可重複執行）

-- 使用者基本資料
CREATE TABLE IF NOT EXISTS people (
  uid TEXT PRIMARY KEY,
  name TEXT DEFAULT '',
  line_name TEXT DEFAULT '',
  updated TEXT
);

-- 活動
CREATE TABLE IF NOT EXISTS events (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  date TEXT NOT NULL,
  end_date TEXT DEFAULT '',
  start_time TEXT DEFAULT '',
  end_time TEXT DEFAULT '',
  all_day INTEGER DEFAULT 0,
  location TEXT DEFAULT '',
  map_url TEXT DEFAULT '',
  online_url TEXT DEFAULT '',
  online_type TEXT DEFAULT '',
  audience TEXT DEFAULT '',
  organizer TEXT DEFAULT '',
  note TEXT DEFAULT '',
  tag TEXT DEFAULT '',
  theme TEXT DEFAULT 'sky',
  cover_v INTEGER DEFAULT 0,
  open INTEGER DEFAULT 1,
  creator TEXT DEFAULT '',
  creator_id TEXT NOT NULL,
  created TEXT,
  updated TEXT
);
CREATE INDEX IF NOT EXISTS idx_events_creator ON events (creator_id);
CREATE INDEX IF NOT EXISTS idx_events_date ON events (date);

-- 活動封面圖（base64，由 /cover?e=<id> 讀出）
CREATE TABLE IF NOT EXISTS covers (
  event_id TEXT PRIMARY KEY,
  mime TEXT NOT NULL,
  data TEXT NOT NULL,
  updated INTEGER
);

-- 活動回覆（參加 yes / 待定 maybe / 不參加 no）
CREATE TABLE IF NOT EXISTS rsvps (
  event_id TEXT NOT NULL,
  uid TEXT NOT NULL,
  name TEXT DEFAULT '',
  status TEXT NOT NULL,
  guests INTEGER DEFAULT 0,
  note TEXT DEFAULT '',
  updated TEXT,
  PRIMARY KEY (event_id, uid)
);
CREATE INDEX IF NOT EXISTS idx_rsvps_uid ON rsvps (uid);

-- 60 天登入通行證
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY,
  uid TEXT NOT NULL,
  line_name TEXT,
  expires INTEGER NOT NULL,
  created INTEGER
);
CREATE INDEX IF NOT EXISTS idx_sessions_uid ON sessions (uid);

-- 一次性交接碼（15 分鐘有效、取用即刪除；供 LINE 內建瀏覽器跳外部瀏覽器 Google 授權或跨站交接）
CREATE TABLE IF NOT EXISTS handoffs (
  ho TEXT PRIMARY KEY,
  token TEXT NOT NULL,
  expires INTEGER,
  uid TEXT,
  line_name TEXT,
  created INTEGER
);
CREATE INDEX IF NOT EXISTS idx_handoffs_uid ON handoffs (uid);

-- 平台管理員
CREATE TABLE IF NOT EXISTS admins (
  uid TEXT PRIMARY KEY,
  name TEXT
);

-- 使用者設定（預設寫入的 Google 日曆，不保存任何 Google token）
CREATE TABLE IF NOT EXISTS user_prefs (
  uid TEXT PRIMARY KEY,
  google_calendar_id TEXT DEFAULT '',
  google_calendar_name TEXT DEFAULT '',
  updated TEXT
);

-- 使用者已同步到 Google 日曆的活動對應（避免重複建立、支援修改後同步更新）
CREATE TABLE IF NOT EXISTS gcal_links (
  uid TEXT NOT NULL,
  event_id TEXT NOT NULL,
  calendar_id TEXT NOT NULL,
  google_event_id TEXT NOT NULL,
  updated TEXT,
  PRIMARY KEY (uid, event_id, calendar_id)
);
CREATE INDEX IF NOT EXISTS idx_gcal_links_event ON gcal_links (event_id);
