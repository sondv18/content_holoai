// SPDX-License-Identifier: GPL-3.0-or-later
// Migration chỉ THÊM MỚI, không sửa migration đã phát hành. Thời gian lưu mili-giây UTC.

export interface Migration {
  name: string;
  sql: string;
}

export const MIGRATIONS: Migration[] = [
  {
    name: '0001_init',
    sql: `
CREATE TABLE app_meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);
CREATE TABLE settings (key TEXT PRIMARY KEY, value_json TEXT NOT NULL, updated_at INTEGER NOT NULL);

CREATE TABLE users (
  id TEXT PRIMARY KEY,
  username TEXT NOT NULL UNIQUE COLLATE NOCASE,
  full_name TEXT NOT NULL,
  password_hash TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('owner','admin','member')),
  active INTEGER NOT NULL DEFAULT 1,
  last_login_at INTEGER,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE sessions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  csrf TEXT NOT NULL,
  ip TEXT,
  user_agent TEXT,
  created_at INTEGER NOT NULL,
  last_seen_at INTEGER NOT NULL,
  expires_at INTEGER NOT NULL
);
CREATE INDEX idx_sessions_user ON sessions(user_id);

CREATE TABLE companies (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  industry TEXT,
  website TEXT,
  note TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  search_text TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE projects (
  id TEXT PRIMARY KEY,
  company_id TEXT NOT NULL REFERENCES companies(id),
  name TEXT NOT NULL,
  description TEXT,
  goal TEXT,
  due_date TEXT,
  archived INTEGER NOT NULL DEFAULT 0,
  search_text TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_projects_company ON projects(company_id);

CREATE TABLE memberships (
  user_id TEXT NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  scope TEXT NOT NULL CHECK (scope IN ('company','project')),
  scope_id TEXT NOT NULL,
  role TEXT NOT NULL CHECK (role IN ('manager','editor','writer','viewer')),
  created_at INTEGER NOT NULL,
  PRIMARY KEY (user_id, scope, scope_id)
);
CREATE INDEX idx_memberships_scope ON memberships(scope, scope_id);

CREATE TABLE brand_kits (
  scope TEXT NOT NULL CHECK (scope IN ('company','project')),
  scope_id TEXT NOT NULL,
  data_json TEXT NOT NULL,
  updated_by TEXT,
  updated_at INTEGER NOT NULL,
  PRIMARY KEY (scope, scope_id)
);

CREATE TABLE brand_rules (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  kind TEXT NOT NULL CHECK (kind IN ('banned_word','required_phrase','instruction')),
  content TEXT NOT NULL,
  severity TEXT NOT NULL CHECK (severity IN ('error','warning','info')),
  enabled INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_brand_rules_scope ON brand_rules(scope, scope_id);

CREATE TABLE brand_terms (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  term TEXT NOT NULL,
  wrong TEXT NOT NULL DEFAULT '',
  note TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_brand_terms_scope ON brand_terms(scope, scope_id);

CREATE TABLE brand_samples (
  id TEXT PRIMARY KEY,
  scope TEXT NOT NULL,
  scope_id TEXT NOT NULL,
  title TEXT NOT NULL,
  content_type TEXT NOT NULL,
  content TEXT NOT NULL,
  note TEXT,
  use_for_ai INTEGER NOT NULL DEFAULT 1,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_brand_samples_scope ON brand_samples(scope, scope_id);

CREATE TABLE articles (
  id TEXT PRIMARY KEY,
  project_id TEXT NOT NULL REFERENCES projects(id),
  title TEXT NOT NULL,
  content_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'idea',
  step TEXT NOT NULL DEFAULT 'brief',
  primary_keyword TEXT,
  meta_title TEXT,
  meta_description TEXT,
  assignee_id TEXT REFERENCES users(id),
  reviewer_id TEXT REFERENCES users(id),
  due_date TEXT,
  brief_json TEXT NOT NULL DEFAULT '{}',
  outline TEXT NOT NULL DEFAULT '',
  doc_json TEXT,
  word_count INTEGER NOT NULL DEFAULT 0,
  revision INTEGER NOT NULL DEFAULT 0,
  search_text TEXT NOT NULL DEFAULT '',
  created_by TEXT,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_articles_project ON articles(project_id, status);
CREATE INDEX idx_articles_assignee ON articles(assignee_id, status);

CREATE TABLE article_versions (
  id TEXT PRIMARY KEY,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  label TEXT,
  doc_json TEXT NOT NULL,
  word_count INTEGER NOT NULL DEFAULT 0,
  created_by TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_versions_article ON article_versions(article_id, created_at);

CREATE TABLE ai_providers (
  id TEXT PRIMARY KEY,
  kind TEXT NOT NULL CHECK (kind IN ('openai','gemini','openai_compatible')),
  name TEXT NOT NULL,
  key_enc TEXT,
  key_hint TEXT,
  base_url TEXT,
  default_model TEXT NOT NULL,
  fast_model TEXT,
  enabled INTEGER NOT NULL DEFAULT 1,
  is_default INTEGER NOT NULL DEFAULT 0,
  price_in REAL NOT NULL DEFAULT 0,
  price_out REAL NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL,
  updated_at INTEGER NOT NULL
);

CREATE TABLE ai_usage (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  project_id TEXT,
  article_id TEXT,
  provider_id TEXT,
  provider_kind TEXT,
  model TEXT,
  task TEXT NOT NULL,
  input_tokens INTEGER NOT NULL DEFAULT 0,
  output_tokens INTEGER NOT NULL DEFAULT 0,
  cost REAL NOT NULL DEFAULT 0,
  ok INTEGER NOT NULL DEFAULT 1,
  error TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_ai_usage_time ON ai_usage(created_at);

CREATE TABLE audit_log (
  id TEXT PRIMARY KEY,
  user_id TEXT,
  action TEXT NOT NULL,
  entity_type TEXT,
  entity_id TEXT,
  meta_json TEXT,
  ip TEXT,
  created_at INTEGER NOT NULL
);
CREATE INDEX idx_audit_time ON audit_log(created_at);
`,
  },
  {
    // Các model khác người viết được chọn (ngoài model chính + model nhanh), mảng JSON.
    name: '0002_ai_provider_models',
    sql: `ALTER TABLE ai_providers ADD COLUMN models_json TEXT NOT NULL DEFAULT '[]';`,
  },
  {
    // AI tự động: hàng đợi việc chạy nền trên máy chủ (lập dàn ý → viết → sửa lỗi → meta).
    name: '0003_ai_jobs',
    sql: `
CREATE TABLE ai_jobs (
  id TEXT PRIMARY KEY,
  batch_id TEXT NOT NULL,
  article_id TEXT NOT NULL REFERENCES articles(id) ON DELETE CASCADE,
  project_id TEXT NOT NULL,
  user_id TEXT NOT NULL,
  provider_id TEXT,
  model TEXT,
  until TEXT NOT NULL,
  status TEXT NOT NULL,
  stage TEXT,
  progress TEXT,
  error TEXT,
  created_at INTEGER NOT NULL,
  started_at INTEGER,
  finished_at INTEGER,
  updated_at INTEGER NOT NULL
);
CREATE INDEX idx_ai_jobs_status ON ai_jobs(status, created_at);
CREATE INDEX idx_ai_jobs_article ON ai_jobs(article_id, created_at);
CREATE INDEX idx_ai_jobs_user ON ai_jobs(user_id, created_at);
ALTER TABLE articles ADD COLUMN ai_auto INTEGER NOT NULL DEFAULT 0;
`,
  },
];
