-- Sadak Saathi SQLite Schema
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS users (
  id TEXT PRIMARY KEY,
  email TEXT NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  full_name TEXT NOT NULL,
  role TEXT NOT NULL DEFAULT 'citizen',
  status TEXT NOT NULL DEFAULT 'active',
  xp INTEGER NOT NULL DEFAULT 0,
  level TEXT NOT NULL DEFAULT 'Road Scout',
  ward TEXT DEFAULT 'Madhapur',
  zone TEXT DEFAULT 'Serilingampally',
  district TEXT DEFAULT 'Rangareddy',
  state TEXT DEFAULT 'Telangana',
  country TEXT DEFAULT 'India',
  phone TEXT DEFAULT '',
  avatar_url TEXT DEFAULT '',
  reset_token TEXT DEFAULT NULL,
  reset_token_expires TEXT DEFAULT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS wards (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  zone TEXT NOT NULL,
  district TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'Telangana',
  country TEXT NOT NULL DEFAULT 'India',
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  length_km REAL NOT NULL DEFAULT 12.0,
  health_score INTEGER NOT NULL DEFAULT 70,
  footpath_coverage_percent INTEGER NOT NULL DEFAULT 55,
  ward_office TEXT NOT NULL,
  department TEXT NOT NULL DEFAULT 'GHMC Engineering (Roads & Maintenance) Department',
  population INTEGER DEFAULT 120000,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS roads (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  road_code TEXT NOT NULL,
  road_type TEXT NOT NULL DEFAULT 'Urban Arterial',
  owner_type TEXT NOT NULL DEFAULT 'GHMC',
  ward TEXT NOT NULL,
  zone TEXT NOT NULL,
  district TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'Telangana',
  country TEXT NOT NULL DEFAULT 'India',
  authority_name TEXT NOT NULL,
  last_repair_date TEXT,
  construction_date TEXT,
  status TEXT NOT NULL DEFAULT 'Moderate',
  length_km REAL NOT NULL DEFAULT 2.5,
  health_score INTEGER NOT NULL DEFAULT 70,
  total_complaints INTEGER NOT NULL DEFAULT 0,
  active_complaints INTEGER NOT NULL DEFAULT 0,
  contractor_id TEXT,
  contractor_name TEXT,
  allocated_budget REAL NOT NULL DEFAULT 0,
  spent_budget REAL NOT NULL DEFAULT 0,
  budget_remaining REAL NOT NULL DEFAULT 0,
  funding_source TEXT DEFAULT 'GHMC Capital Works Fund',
  traffic_density TEXT DEFAULT 'High',
  footpath_coverage_percent INTEGER DEFAULT 60,
  coordinates_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS contractors (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  registration_no TEXT NOT NULL,
  contact_email TEXT,
  phone TEXT,
  zone TEXT,
  specialization TEXT DEFAULT 'Asphalt & Urban Roads',
  completed_jobs INTEGER NOT NULL DEFAULT 0,
  active_projects INTEGER NOT NULL DEFAULT 0,
  open_complaints INTEGER NOT NULL DEFAULT 0,
  budget_managed REAL NOT NULL DEFAULT 0,
  reliability_score REAL NOT NULL DEFAULT 75,
  resolution_rate REAL NOT NULL DEFAULT 75,
  citizen_rating REAL NOT NULL DEFAULT 4.0,
  repair_completion_rate REAL NOT NULL DEFAULT 80,
  accountability_score INTEGER NOT NULL DEFAULT 75,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS authorities (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  department TEXT NOT NULL,
  level TEXT NOT NULL,
  zone TEXT,
  district TEXT,
  state TEXT DEFAULT 'Telangana',
  contact_email TEXT,
  accountability_score INTEGER NOT NULL DEFAULT 78,
  avg_resolution_hours INTEGER NOT NULL DEFAULT 48,
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS complaints (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  description TEXT NOT NULL,
  category TEXT NOT NULL,
  severity TEXT NOT NULL DEFAULT 'Medium',
  status TEXT NOT NULL DEFAULT 'Submitted',
  lat REAL NOT NULL,
  lng REAL NOT NULL,
  address TEXT DEFAULT '',
  road_id TEXT,
  road_name TEXT DEFAULT '',
  ward TEXT NOT NULL,
  zone TEXT NOT NULL,
  district TEXT NOT NULL,
  state TEXT NOT NULL DEFAULT 'Telangana',
  country TEXT NOT NULL DEFAULT 'India',
  authority TEXT NOT NULL,
  authority_chain_json TEXT NOT NULL DEFAULT '[]',
  media_urls_json TEXT NOT NULL DEFAULT '[]',
  annotated_image_url TEXT,
  ai_confidence REAL DEFAULT 0,
  ai_severity_score REAL DEFAULT 5,
  ai_issue_type TEXT,
  ai_source TEXT DEFAULT 'fallback',
  is_duplicate INTEGER NOT NULL DEFAULT 0,
  duplicate_of_id TEXT,
  upvotes INTEGER NOT NULL DEFAULT 0,
  upvoted_by_json TEXT NOT NULL DEFAULT '[]',
  verified_count INTEGER NOT NULL DEFAULT 0,
  verified_by_json TEXT NOT NULL DEFAULT '[]',
  reporter_id TEXT,
  reporter_name TEXT DEFAULT 'Citizen',
  reporter_email TEXT DEFAULT '',
  contractor_id TEXT,
  contractor_name TEXT,
  assigned_by TEXT,
  assigned_at TEXT,
  resolved_at TEXT,
  created_date TEXT NOT NULL,
  updated_date TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ai_analyses (
  id TEXT PRIMARY KEY,
  complaint_id TEXT NOT NULL,
  road_id TEXT,
  authority TEXT,
  contractor_id TEXT,
  original_image TEXT,
  annotated_image TEXT,
  issue_type TEXT,
  confidence REAL,
  severity_score REAL,
  duplicate_detection INTEGER NOT NULL DEFAULT 0,
  bounding_boxes_json TEXT NOT NULL DEFAULT '[]',
  detection_metadata_json TEXT NOT NULL DEFAULT '{}',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS repairs (
  id TEXT PRIMARY KEY,
  road_id TEXT NOT NULL,
  road_name TEXT NOT NULL,
  complaint_id TEXT,
  contractor_id TEXT,
  contractor_name TEXT,
  title TEXT NOT NULL,
  description TEXT DEFAULT '',
  status TEXT NOT NULL DEFAULT 'Assigned',
  progress_percent INTEGER NOT NULL DEFAULT 0,
  estimated_cost REAL NOT NULL DEFAULT 0,
  spent_cost REAL NOT NULL DEFAULT 0,
  started_at TEXT,
  completed_at TEXT,
  created_by TEXT,
  created_date TEXT NOT NULL,
  updated_date TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS forums (
  id TEXT PRIMARY KEY,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  topic TEXT NOT NULL DEFAULT 'Trending',
  road_id TEXT,
  road_name TEXT DEFAULT '',
  authority_name TEXT DEFAULT '',
  ward TEXT DEFAULT '',
  zone TEXT DEFAULT '',
  author_id TEXT,
  author_name TEXT NOT NULL,
  author_level TEXT DEFAULT 'Road Scout',
  upvotes INTEGER NOT NULL DEFAULT 0,
  downvotes INTEGER NOT NULL DEFAULT 0,
  voted_by_json TEXT NOT NULL DEFAULT '{}',
  views INTEGER NOT NULL DEFAULT 0,
  comments_json TEXT NOT NULL DEFAULT '[]',
  created_date TEXT NOT NULL,
  updated_date TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  user_email TEXT,
  title TEXT NOT NULL,
  message TEXT NOT NULL,
  type TEXT NOT NULL DEFAULT 'system_alert',
  link TEXT DEFAULT '/complaints',
  is_read INTEGER NOT NULL DEFAULT 0,
  created_date TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS xp_events (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  user_email TEXT,
  action TEXT NOT NULL,
  points INTEGER NOT NULL,
  reference_id TEXT,
  description TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  actor_id TEXT,
  actor_email TEXT,
  actor_role TEXT,
  action TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  old_value TEXT,
  new_value TEXT,
  notes TEXT DEFAULT '',
  created_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  file_name TEXT NOT NULL,
  version TEXT DEFAULT 'v1',
  status TEXT NOT NULL DEFAULT 'Ready',
  city TEXT DEFAULT 'Hyderabad',
  rows_processed INTEGER NOT NULL DEFAULT 0,
  generated_json TEXT NOT NULL DEFAULT '{}',
  detected_columns_json TEXT NOT NULL DEFAULT '[]',
  dataset_type TEXT DEFAULT 'road_health',
  errors_json TEXT NOT NULL DEFAULT '[]',
  upload_date TEXT NOT NULL,
  updated_date TEXT NOT NULL
);
