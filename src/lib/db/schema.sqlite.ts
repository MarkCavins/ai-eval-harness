export const SQLITE_SCHEMA = `
PRAGMA journal_mode = WAL;
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  active_version TEXT NOT NULL DEFAULT 'v1.0',
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS dataset_versions (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL,
  version TEXT NOT NULL,
  is_immutable INTEGER NOT NULL DEFAULT 1,
  changelog TEXT NOT NULL DEFAULT '',
  snapshot_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  UNIQUE (dataset_id, version),
  FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS test_cases (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL,
  title TEXT NOT NULL,
  category TEXT NOT NULL,
  system_prompt TEXT NOT NULL,
  user_prompt TEXT NOT NULL,
  tools_json TEXT NOT NULL,
  mock_responses_json TEXT NOT NULL,
  expected_trajectory_json TEXT NOT NULL,
  criteria_json TEXT NOT NULL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  FOREIGN KEY (dataset_id) REFERENCES datasets(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS gate_policies (
  environment TEXT PRIMARY KEY,
  min_deterministic_pass_rate REAL NOT NULL,
  min_hallucination_score REAL NOT NULL,
  min_tone_score REAL NOT NULL,
  min_safety_score REAL NOT NULL,
  max_latency_ms INTEGER NOT NULL,
  max_cost_usd REAL NOT NULL,
  block_on_safety_violation INTEGER NOT NULL DEFAULT 1,
  require_hitl_for_regressions INTEGER NOT NULL DEFAULT 1,
  updated_by TEXT NOT NULL DEFAULT 'system',
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS eval_runs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  dataset_id TEXT NOT NULL,
  dataset_version TEXT NOT NULL,
  environment TEXT NOT NULL,
  mode TEXT NOT NULL,
  status TEXT NOT NULL,
  gate_status TEXT NOT NULL,
  baseline_config_json TEXT NOT NULL,
  candidate_config_json TEXT NOT NULL,
  summary_json TEXT,
  gate_evaluation_json TEXT,
  triggered_by TEXT NOT NULL DEFAULT 'web-ui',
  commit_sha TEXT,
  error_message TEXT,
  created_at TEXT NOT NULL,
  started_at TEXT,
  completed_at TEXT
);

CREATE TABLE IF NOT EXISTS eval_results (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  test_case_id TEXT NOT NULL,
  test_case_title TEXT NOT NULL,
  category TEXT NOT NULL,
  baseline_trace_json TEXT NOT NULL,
  candidate_trace_json TEXT NOT NULL,
  baseline_deterministic_json TEXT NOT NULL,
  candidate_deterministic_json TEXT NOT NULL,
  baseline_judge_json TEXT NOT NULL,
  candidate_judge_json TEXT NOT NULL,
  regression_flagged INTEGER NOT NULL DEFAULT 0,
  regression_reasons_json TEXT NOT NULL,
  hitl_status TEXT NOT NULL DEFAULT 'not_required',
  created_at TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES eval_runs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS hitl_reviews (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL,
  result_id TEXT,
  reviewer TEXT NOT NULL,
  decision TEXT NOT NULL,
  comment TEXT NOT NULL,
  created_at TEXT NOT NULL,
  FOREIGN KEY (run_id) REFERENCES eval_runs(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  metadata_json TEXT NOT NULL,
  created_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_eval_results_run_id ON eval_results(run_id);
CREATE INDEX IF NOT EXISTS idx_hitl_reviews_run_id ON hitl_reviews(run_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
`;
