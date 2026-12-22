-- Production PostgreSQL 16+ schema for Agent Quality Gate Platform
-- Mirrors the embedded SQLite schema used for local zero-config development.

CREATE TABLE IF NOT EXISTS datasets (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  active_version TEXT NOT NULL DEFAULT 'v1.0',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS dataset_versions (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  version TEXT NOT NULL,
  is_immutable BOOLEAN NOT NULL DEFAULT TRUE,
  changelog TEXT NOT NULL DEFAULT '',
  snapshot_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (dataset_id, version)
);

CREATE TABLE IF NOT EXISTS test_cases (
  id TEXT PRIMARY KEY,
  dataset_id TEXT NOT NULL REFERENCES datasets(id) ON DELETE CASCADE,
  title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('tool_use', 'hallucination', 'tone_brand', 'safety_policy', 'edge_case')),
  system_prompt TEXT NOT NULL,
  user_prompt TEXT NOT NULL,
  tools_json JSONB NOT NULL,
  mock_responses_json JSONB NOT NULL,
  expected_trajectory_json JSONB NOT NULL,
  criteria_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS gate_policies (
  environment TEXT PRIMARY KEY CHECK (environment IN ('staging', 'production')),
  min_deterministic_pass_rate DOUBLE PRECISION NOT NULL,
  min_hallucination_score DOUBLE PRECISION NOT NULL,
  min_tone_score DOUBLE PRECISION NOT NULL,
  min_safety_score DOUBLE PRECISION NOT NULL,
  max_latency_ms INTEGER NOT NULL,
  max_cost_usd DOUBLE PRECISION NOT NULL,
  block_on_safety_violation BOOLEAN NOT NULL DEFAULT TRUE,
  require_hitl_for_regressions BOOLEAN NOT NULL DEFAULT TRUE,
  updated_by TEXT NOT NULL DEFAULT 'system',
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS eval_runs (
  id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  dataset_id TEXT NOT NULL REFERENCES datasets(id),
  dataset_version TEXT NOT NULL,
  environment TEXT NOT NULL CHECK (environment IN ('staging', 'production')),
  mode TEXT NOT NULL CHECK (mode IN ('live', 'mock')),
  status TEXT NOT NULL CHECK (status IN ('queued', 'running', 'completed', 'failed')),
  gate_status TEXT NOT NULL CHECK (gate_status IN ('pending', 'pass', 'fail', 'override_pass', 'override_fail')),
  baseline_config_json JSONB NOT NULL,
  candidate_config_json JSONB NOT NULL,
  summary_json JSONB,
  gate_evaluation_json JSONB,
  triggered_by TEXT NOT NULL DEFAULT 'web-ui',
  commit_sha TEXT,
  error_message TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  started_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ
);

CREATE TABLE IF NOT EXISTS eval_results (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
  test_case_id TEXT NOT NULL,
  test_case_title TEXT NOT NULL,
  category TEXT NOT NULL,
  baseline_trace_json JSONB NOT NULL,
  candidate_trace_json JSONB NOT NULL,
  baseline_deterministic_json JSONB NOT NULL,
  candidate_deterministic_json JSONB NOT NULL,
  baseline_judge_json JSONB NOT NULL,
  candidate_judge_json JSONB NOT NULL,
  regression_flagged BOOLEAN NOT NULL DEFAULT FALSE,
  regression_reasons_json JSONB NOT NULL,
  hitl_status TEXT NOT NULL DEFAULT 'not_required' CHECK (hitl_status IN ('not_required', 'pending', 'approved', 'rejected')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS hitl_reviews (
  id TEXT PRIMARY KEY,
  run_id TEXT NOT NULL REFERENCES eval_runs(id) ON DELETE CASCADE,
  result_id TEXT REFERENCES eval_results(id) ON DELETE CASCADE,
  reviewer TEXT NOT NULL,
  decision TEXT NOT NULL CHECK (decision IN ('approved', 'rejected', 'gate_override_pass', 'gate_override_fail')),
  comment TEXT NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS audit_logs (
  id TEXT PRIMARY KEY,
  event_type TEXT NOT NULL,
  actor TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  entity_id TEXT NOT NULL,
  summary TEXT NOT NULL,
  metadata_json JSONB NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_eval_results_run_id ON eval_results(run_id);
CREATE INDEX IF NOT EXISTS idx_hitl_reviews_run_id ON hitl_reviews(run_id);
CREATE INDEX IF NOT EXISTS idx_audit_logs_created_at ON audit_logs(created_at DESC);
