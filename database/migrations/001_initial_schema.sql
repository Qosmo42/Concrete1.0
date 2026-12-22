-- DeployFlow PostgreSQL Reference Schema
-- Migration: 001_initial_schema.sql
-- Covers all 11 core entities with foreign keys, timestamps, and indexes.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  name VARCHAR(80) NOT NULL,
  email VARCHAR(160) NOT NULL UNIQUE,
  password_hash TEXT NOT NULL,
  role VARCHAR(20) NOT NULL DEFAULT 'developer',
  avatar_url TEXT,
  github_login VARCHAR(80),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE github_connections (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL UNIQUE REFERENCES users(id) ON DELETE CASCADE,
  github_user_id TEXT NOT NULL,
  login VARCHAR(80) NOT NULL,
  avatar_url TEXT,
  profile_url TEXT,
  encrypted_access_token TEXT NOT NULL,
  scopes TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[],
  connected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  name VARCHAR(80) NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  repo_owner VARCHAR(80) NOT NULL,
  repo_name VARCHAR(120) NOT NULL,
  repo_full_name VARCHAR(200) NOT NULL,
  repo_url TEXT NOT NULL,
  default_branch VARCHAR(80) NOT NULL DEFAULT 'main',
  visibility VARCHAR(16) NOT NULL DEFAULT 'public',
  framework VARCHAR(24) NOT NULL,
  package_manager VARCHAR(16) NOT NULL,
  install_command TEXT NOT NULL,
  test_command TEXT NOT NULL,
  build_command TEXT NOT NULL,
  output_directory VARCHAR(120) NOT NULL DEFAULT 'dist',
  deploy_provider VARCHAR(24) NOT NULL DEFAULT 'vercel',
  provider_project_id TEXT,
  environment VARCHAR(24) NOT NULL DEFAULT 'production',
  has_dockerfile BOOLEAN NOT NULL DEFAULT FALSE,
  dockerfile_content TEXT,
  last_commit_sha VARCHAR(40),
  last_commit_message TEXT,
  last_commit_author VARCHAR(80),
  last_commit_date TIMESTAMPTZ,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_projects_user ON projects(user_id);
CREATE INDEX idx_projects_repo ON projects(LOWER(repo_full_name));

CREATE TABLE pipelines (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  name VARCHAR(100) NOT NULL,
  branch VARCHAR(80) NOT NULL DEFAULT 'main',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  auto_trigger_on_push BOOLEAN NOT NULL DEFAULT TRUE,
  include_docker_build BOOLEAN NOT NULL DEFAULT FALSE,
  docker_image_name TEXT,
  deploy_provider VARCHAR(24) NOT NULL DEFAULT 'vercel',
  environment VARCHAR(24) NOT NULL DEFAULT 'production',
  workflow_file_path TEXT NOT NULL,
  last_run_at TIMESTAMPTZ,
  last_run_status VARCHAR(20),
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_pipelines_project ON pipelines(project_id);

CREATE TABLE pipeline_stages (
  id TEXT PRIMARY KEY,
  pipeline_id TEXT NOT NULL REFERENCES pipelines(id) ON DELETE CASCADE,
  stage_order INT NOT NULL,
  stage_key VARCHAR(24) NOT NULL,
  name VARCHAR(80) NOT NULL,
  command TEXT NOT NULL DEFAULT '',
  enabled BOOLEAN NOT NULL DEFAULT TRUE,
  optional BOOLEAN NOT NULL DEFAULT FALSE
);
CREATE INDEX idx_pipeline_stages_pipeline ON pipeline_stages(pipeline_id, stage_order);

CREATE TABLE builds (
  id TEXT PRIMARY KEY,
  build_number INT NOT NULL,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  pipeline_id TEXT NOT NULL REFERENCES pipelines(id) ON DELETE CASCADE,
  commit_sha VARCHAR(40) NOT NULL,
  commit_message TEXT NOT NULL,
  branch VARCHAR(80) NOT NULL,
  trigger_type VARCHAR(20) NOT NULL,
  status VARCHAR(20) NOT NULL,
  duration_sec INT NOT NULL DEFAULT 0,
  tests_passed INT NOT NULL DEFAULT 0,
  tests_failed INT NOT NULL DEFAULT 0,
  tests_executed BOOLEAN NOT NULL DEFAULT FALSE,
  github_run_id BIGINT,
  github_run_url TEXT,
  execution_mode VARCHAR(24) NOT NULL,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX idx_builds_user_created ON builds(user_id, created_at DESC);
CREATE INDEX idx_builds_project ON builds(project_id);

CREATE TABLE build_logs (
  id TEXT PRIMARY KEY,
  build_id TEXT NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
  stage_key VARCHAR(24) NOT NULL,
  level VARCHAR(16) NOT NULL,
  message TEXT NOT NULL,
  logged_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_build_logs_build ON build_logs(build_id, logged_at);

CREATE TABLE deployment_environments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  var_key VARCHAR(120) NOT NULL,
  encrypted_value TEXT NOT NULL,
  environment VARCHAR(24) NOT NULL,
  is_secret BOOLEAN NOT NULL DEFAULT TRUE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE(project_id, var_key, environment)
);

CREATE TABLE deployments (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL REFERENCES projects(id) ON DELETE CASCADE,
  build_id TEXT NOT NULL REFERENCES builds(id) ON DELETE CASCADE,
  branch VARCHAR(80) NOT NULL,
  commit_sha VARCHAR(40) NOT NULL,
  environment VARCHAR(24) NOT NULL,
  provider VARCHAR(24) NOT NULL,
  status VARCHAR(20) NOT NULL,
  deployment_url TEXT,
  provider_deployment_id TEXT,
  duration_sec INT NOT NULL DEFAULT 0,
  rollback_from_id TEXT REFERENCES deployments(id),
  execution_mode VARCHAR(24) NOT NULL,
  note TEXT,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  finished_at TIMESTAMPTZ
);
CREATE INDEX idx_deployments_user_created ON deployments(user_id, created_at DESC);

CREATE TABLE notifications (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  type VARCHAR(40) NOT NULL,
  title VARCHAR(160) NOT NULL,
  message TEXT NOT NULL,
  project_id TEXT,
  build_id TEXT,
  deployment_id TEXT,
  read BOOLEAN NOT NULL DEFAULT FALSE,
  is_demo BOOLEAN NOT NULL DEFAULT FALSE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_notifications_user_unread ON notifications(user_id, read, created_at DESC);

CREATE TABLE webhook_events (
  id TEXT PRIMARY KEY,
  user_id TEXT REFERENCES users(id) ON DELETE SET NULL,
  event_type VARCHAR(40) NOT NULL,
  delivery_id TEXT NOT NULL,
  repository VARCHAR(200) NOT NULL,
  branch VARCHAR(80),
  commit_sha VARCHAR(40),
  commit_message TEXT,
  sender VARCHAR(80),
  signature_valid BOOLEAN NOT NULL,
  triggered_pipeline_id TEXT,
  status VARCHAR(20) NOT NULL,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX idx_webhook_events_user ON webhook_events(user_id, received_at DESC);
