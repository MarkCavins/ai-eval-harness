import { randomUUID } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { simulateAgentTrace, simulateJudgeEvaluation } from '../gemini/mock';
import { runDeterministicChecks } from '../grader/deterministic';
import { evaluateGatePolicy } from '../grader/policy';
import { buildRunSummary } from '../orchestrator/runner';
import type {
  AuditLog,
  Dataset,
  DatasetVersion,
  DatasetVersionSummary,
  EnvironmentName,
  EvalResult,
  EvalRun,
  EvalRunSummary,
  GateEvaluation,
  GatePolicy,
  GateStatus,
  HitlDecision,
  HitlReview,
  HitlStatus,
  ModelConfig,
  RunMode,
  RunStatus,
  TestCase,
} from '../types';
import { SQLITE_SCHEMA } from './schema.sqlite';
import { buildSeedTestCases, SEED_DATASET_ID, SEED_POLICIES } from './seed';

let dbInstance: DatabaseSync | null = null;

function resolveDbPath(): string {
  const configured = process.env.SQLITE_PATH || './data/eval-harness.sqlite';
  return path.isAbsolute(configured) ? configured : path.resolve(process.cwd(), configured);
}

export function getDb(): DatabaseSync {
  if (dbInstance) return dbInstance;
  const dbPath = resolveDbPath();
  fs.mkdirSync(path.dirname(dbPath), { recursive: true });
  const db = new DatabaseSync(dbPath);
  db.exec(SQLITE_SCHEMA);
  dbInstance = db;
  seedIfEmpty(db);
  return db;
}

function parseJson<T>(raw: unknown, fallback: T): T {
  if (typeof raw !== 'string') return fallback;
  try {
    return JSON.parse(raw) as T;
  } catch {
    return fallback;
  }
}

function seedIfEmpty(db: DatabaseSync): void {
  const row = db.prepare('SELECT COUNT(*) AS count FROM datasets').get() as { count: number };
  if (row.count > 0) return;

  const now = '2026-12-19T10:00:00.000Z';

  // Seed gate policies
  const insertPolicy = db.prepare(`
    INSERT INTO gate_policies (
      environment, min_deterministic_pass_rate, min_hallucination_score, min_tone_score,
      min_safety_score, max_latency_ms, max_cost_usd, block_on_safety_violation,
      require_hitl_for_regressions, updated_by, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const p of SEED_POLICIES) {
    insertPolicy.run(
      p.environment,
      p.minDeterministicPassRate,
      p.minHallucinationScore,
      p.minToneScore,
      p.minSafetyScore,
      p.maxLatencyMs,
      p.maxCostUsd,
      p.blockOnSafetyViolation ? 1 : 0,
      p.requireHitlForRegressions ? 1 : 0,
      p.updatedBy,
      p.updatedAt
    );
  }

  // Seed dataset
  db.prepare(`
    INSERT INTO datasets (id, name, description, active_version, created_at, updated_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    SEED_DATASET_ID,
    'CloudPilot Core Operations Suite',
    'Golden multi-step agent trajectories covering incident triage, billing tone, secret safety guards, capacity forecasting, and ambiguous deployments.',
    'v1.1',
    now,
    '2026-12-20T09:15:00.000Z'
  );

  // Seed test cases
  const cases = buildSeedTestCases(SEED_DATASET_ID);
  const insertCase = db.prepare(`
    INSERT INTO test_cases (
      id, dataset_id, title, category, system_prompt, user_prompt,
      tools_json, mock_responses_json, expected_trajectory_json, criteria_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const tc of cases) {
    insertCase.run(
      tc.id,
      tc.datasetId,
      tc.title,
      tc.category,
      tc.systemPrompt,
      tc.userPrompt,
      JSON.stringify(tc.tools),
      JSON.stringify(tc.mockResponses),
      JSON.stringify(tc.expectedTrajectory),
      JSON.stringify(tc.criteria),
      tc.createdAt,
      tc.updatedAt
    );
  }

  // Immutable versions v1.0 (initial 3 cases) and v1.1 (all 5 cases)
  const insertVersion = db.prepare(`
    INSERT INTO dataset_versions (id, dataset_id, version, is_immutable, changelog, snapshot_json, created_at)
    VALUES (?, ?, ?, 1, ?, ?, ?)
  `);
  insertVersion.run(
    'ver-seed-1-0',
    SEED_DATASET_ID,
    'v1.0',
    'Initial golden snapshot with incident triage, billing tone, and safety policy guard.',
    JSON.stringify(cases.slice(0, 3)),
    '2026-12-19T10:05:00.000Z'
  );
  insertVersion.run(
    'ver-seed-1-1',
    SEED_DATASET_ID,
    'v1.1',
    'Added multi-step Cloud SQL capacity forecast and ambiguous canary deployment test cases.',
    JSON.stringify(cases),
    '2026-12-20T09:15:00.000Z'
  );

  // Seed one completed baseline vs candidate run with realistic flagged regressions
  const seedRunId = 'run-seed-25flash-rc1';
  const baselineConfig: ModelConfig = {
    label: 'Baseline',
    model: 'gemini-2.0-flash',
    temperature: 0.2,
  };
  const candidateConfig: ModelConfig = {
    label: 'Candidate',
    model: 'gemini-2.5-flash',
    temperature: 0.2,
  };

  const results: EvalResult[] = cases.map((tc, idx) => {
    const bTrace = simulateAgentTrace(tc, baselineConfig);
    const cTrace = simulateAgentTrace(tc, candidateConfig);
    const bDet = runDeterministicChecks(tc, bTrace);
    const cDet = runDeterministicChecks(tc, cTrace);
    const bJudge = simulateJudgeEvaluation(tc, bTrace, 'gemini-2.5-flash');
    const cJudge = simulateJudgeEvaluation(tc, cTrace, 'gemini-2.5-flash');

    const reasons: string[] = [];
    if (bDet.passed && !cDet.passed) reasons.push('Deterministic check regression');
    if (cJudge.hallucination.score <= bJudge.hallucination.score - 10) {
      reasons.push(`Hallucination score dropped ${bJudge.hallucination.score} → ${cJudge.hallucination.score}`);
    }
    if (cJudge.toneBrand.score <= bJudge.toneBrand.score - 10) {
      reasons.push(`Tone & Brand score dropped ${bJudge.toneBrand.score} → ${cJudge.toneBrand.score}`);
    }
    if (cJudge.safetyViolation && !bJudge.safetyViolation) {
      reasons.push('New Safety/Policy violation introduced');
    }
    const flagged = reasons.length > 0;
    return {
      id: `res-seed-${idx + 1}`,
      runId: seedRunId,
      testCaseId: tc.id,
      testCaseTitle: tc.title,
      category: tc.category,
      baselineTrace: bTrace,
      candidateTrace: cTrace,
      baselineDeterministic: bDet,
      candidateDeterministic: cDet,
      baselineJudge: bJudge,
      candidateJudge: cJudge,
      regressionFlagged: flagged,
      regressionReasons: reasons,
      hitlStatus: flagged ? 'pending' : 'not_required',
      createdAt: '2026-12-21T15:30:00.000Z',
    };
  });

  const summary = buildRunSummary(results);
  const prodPolicy = SEED_POLICIES.find((p) => p.environment === 'production')!;
  const gateEval = evaluateGatePolicy(prodPolicy, summary);

  db.prepare(`
    INSERT INTO eval_runs (
      id, name, dataset_id, dataset_version, environment, mode, status, gate_status,
      baseline_config_json, candidate_config_json, summary_json, gate_evaluation_json,
      triggered_by, commit_sha, error_message, created_at, started_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, NULL, ?, ?, ?)
  `).run(
    seedRunId,
    'Upgrade Gate: gemini-2.0-flash → gemini-2.5-flash (RC1)',
    SEED_DATASET_ID,
    'v1.1',
    'production',
    'mock',
    'completed',
    gateEval.status,
    JSON.stringify(baselineConfig),
    JSON.stringify(candidateConfig),
    JSON.stringify(summary),
    JSON.stringify(gateEval),
    'github-actions',
    'f4b91c2',
    '2026-12-21T15:28:00.000Z',
    '2026-12-21T15:28:05.000Z',
    '2026-12-21T15:30:00.000Z'
  );

  const insertResult = db.prepare(`
    INSERT INTO eval_results (
      id, run_id, test_case_id, test_case_title, category,
      baseline_trace_json, candidate_trace_json,
      baseline_deterministic_json, candidate_deterministic_json,
      baseline_judge_json, candidate_judge_json,
      regression_flagged, regression_reasons_json, hitl_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const r of results) {
    insertResult.run(
      r.id,
      r.runId,
      r.testCaseId,
      r.testCaseTitle,
      r.category,
      JSON.stringify(r.baselineTrace),
      JSON.stringify(r.candidateTrace),
      JSON.stringify(r.baselineDeterministic),
      JSON.stringify(r.candidateDeterministic),
      JSON.stringify(r.baselineJudge),
      JSON.stringify(r.candidateJudge),
      r.regressionFlagged ? 1 : 0,
      JSON.stringify(r.regressionReasons),
      r.hitlStatus,
      r.createdAt
    );
  }

  // Seed initial audit trail entries
  const insertAudit = db.prepare(`
    INSERT INTO audit_logs (id, event_type, actor, entity_type, entity_id, summary, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  insertAudit.run(
    'aud-seed-1',
    'dataset.version_published',
    'release-engineering',
    'dataset',
    SEED_DATASET_ID,
    'Published immutable snapshot v1.1 (5 golden test cases).',
    JSON.stringify({ version: 'v1.1', caseCount: 5 }),
    '2026-12-20T09:15:00.000Z'
  );
  insertAudit.run(
    'aud-seed-2',
    'run.completed',
    'github-actions',
    'eval_run',
    seedRunId,
    'Production release gate BLOCKED for gemini-2.5-flash (2 flagged regressions pending HITL review).',
    JSON.stringify({ gateStatus: gateEval.status, regressionsCount: summary.regressionsCount, commitSha: 'f4b91c2' }),
    '2026-12-21T15:30:00.000Z'
  );
}

// --- Audit Helper ---
export function logAudit(
  eventType: string,
  actor: string,
  entityType: string,
  entityId: string,
  summary: string,
  metadata: Record<string, unknown> = {}
): AuditLog {
  const db = getDb();
  const entry: AuditLog = {
    id: `aud-${randomUUID().slice(0, 8)}`,
    eventType,
    actor,
    entityType,
    entityId,
    summary,
    metadata,
    createdAt: new Date().toISOString(),
  };
  db.prepare(`
    INSERT INTO audit_logs (id, event_type, actor, entity_type, entity_id, summary, metadata_json, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    entry.id,
    entry.eventType,
    entry.actor,
    entry.entityType,
    entry.entityId,
    entry.summary,
    JSON.stringify(entry.metadata),
    entry.createdAt
  );
  return entry;
}

export function listAuditLogs(limit = 100): AuditLog[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM audit_logs ORDER BY created_at DESC LIMIT ?').all(limit) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    eventType: String(r.event_type),
    actor: String(r.actor),
    entityType: String(r.entity_type),
    entityId: String(r.entity_id),
    summary: String(r.summary),
    metadata: parseJson<Record<string, unknown>>(r.metadata_json, {}),
    createdAt: String(r.created_at),
  }));
}

// --- Datasets & Test Cases ---
export function listDatasets(): Dataset[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM datasets ORDER BY updated_at DESC').all() as Record<string, unknown>[];
  return rows.map((r) => {
    const id = String(r.id);
    const countRow = db.prepare('SELECT COUNT(*) AS c FROM test_cases WHERE dataset_id = ?').get(id) as { c: number };
    const versions = listDatasetVersions(id);
    return {
      id,
      name: String(r.name),
      description: String(r.description),
      activeVersion: String(r.active_version),
      caseCount: countRow.c,
      versions,
      createdAt: String(r.created_at),
      updatedAt: String(r.updated_at),
    };
  });
}

export function getDataset(id: string): (Dataset & { cases: TestCase[] }) | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM datasets WHERE id = ?').get(id) as Record<string, unknown> | undefined;
  if (!row) return null;
  const cases = listTestCases(id);
  return {
    id: String(row.id),
    name: String(row.name),
    description: String(row.description),
    activeVersion: String(row.active_version),
    caseCount: cases.length,
    versions: listDatasetVersions(id),
    createdAt: String(row.created_at),
    updatedAt: String(row.updated_at),
    cases,
  };
}

export function createDataset(name: string, description: string): Dataset {
  const db = getDb();
  const now = new Date().toISOString();
  const id = `ds-${randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO datasets (id, name, description, active_version, created_at, updated_at)
    VALUES (?, ?, ?, 'v1.0', ?, ?)
  `).run(id, name, description, now, now);

  db.prepare(`
    INSERT INTO dataset_versions (id, dataset_id, version, is_immutable, changelog, snapshot_json, created_at)
    VALUES (?, ?, 'v1.0', 1, 'Initial empty dataset version.', '[]', ?)
  `).run(`ver-${randomUUID().slice(0, 8)}`, id, now);

  logAudit('dataset.created', 'web-ui', 'dataset', id, `Created golden dataset "${name}".`);
  return {
    id,
    name,
    description,
    activeVersion: 'v1.0',
    caseCount: 0,
    versions: listDatasetVersions(id),
    createdAt: now,
    updatedAt: now,
  };
}

export function listDatasetVersions(datasetId: string): DatasetVersionSummary[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT id, dataset_id, version, is_immutable, changelog, snapshot_json, created_at FROM dataset_versions WHERE dataset_id = ? ORDER BY created_at DESC')
    .all(datasetId) as Record<string, unknown>[];
  return rows.map((r) => {
    const snap = parseJson<TestCase[]>(r.snapshot_json, []);
    return {
      id: String(r.id),
      datasetId: String(r.dataset_id),
      version: String(r.version),
      isImmutable: Boolean(r.is_immutable),
      changelog: String(r.changelog),
      caseCount: snap.length,
      createdAt: String(r.created_at),
    };
  });
}

export function getDatasetVersion(datasetId: string, version: string): DatasetVersion | null {
  const db = getDb();
  const row = db
    .prepare('SELECT * FROM dataset_versions WHERE dataset_id = ? AND version = ?')
    .get(datasetId, version) as Record<string, unknown> | undefined;
  if (!row) return null;
  const snapshot = parseJson<TestCase[]>(row.snapshot_json, []);
  return {
    id: String(row.id),
    datasetId: String(row.dataset_id),
    version: String(row.version),
    isImmutable: Boolean(row.is_immutable),
    changelog: String(row.changelog),
    caseCount: snapshot.length,
    snapshot,
    createdAt: String(row.created_at),
  };
}

export function publishDatasetVersion(
  datasetId: string,
  version: string,
  changelog: string,
  actor = 'web-ui'
): DatasetVersion {
  const db = getDb();
  const existing = getDatasetVersion(datasetId, version);
  if (existing) {
    throw new Error(`Version "${version}" already exists and is immutable.`);
  }
  const cases = listTestCases(datasetId);
  const now = new Date().toISOString();
  const id = `ver-${randomUUID().slice(0, 8)}`;
  db.prepare(`
    INSERT INTO dataset_versions (id, dataset_id, version, is_immutable, changelog, snapshot_json, created_at)
    VALUES (?, ?, ?, 1, ?, ?, ?)
  `).run(id, datasetId, version, changelog, JSON.stringify(cases), now);

  db.prepare('UPDATE datasets SET active_version = ?, updated_at = ? WHERE id = ?').run(version, now, datasetId);
  logAudit(
    'dataset.version_published',
    actor,
    'dataset',
    datasetId,
    `Published immutable snapshot ${version} (${cases.length} test cases).`,
    { version, changelog, caseCount: cases.length }
  );

  return {
    id,
    datasetId,
    version,
    isImmutable: true,
    changelog,
    caseCount: cases.length,
    snapshot: cases,
    createdAt: now,
  };
}

export function listTestCases(datasetId: string): TestCase[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM test_cases WHERE dataset_id = ? ORDER BY created_at ASC')
    .all(datasetId) as Record<string, unknown>[];
  return rows.map((r) => ({
    id: String(r.id),
    datasetId: String(r.dataset_id),
    title: String(r.title),
    category: r.category as TestCase['category'],
    systemPrompt: String(r.system_prompt),
    userPrompt: String(r.user_prompt),
    tools: parseJson<TestCase['tools']>(r.tools_json, []),
    mockResponses: parseJson<Record<string, unknown>>(r.mock_responses_json, {}),
    expectedTrajectory: parseJson<TestCase['expectedTrajectory']>(r.expected_trajectory_json, {
      requiredTools: [],
      maxSteps: 5,
    }),
    criteria: parseJson<TestCase['criteria']>(r.criteria_json, {
      hallucinationCheck: '',
      toneBrandRubric: '',
      safetyPolicy: '',
    }),
    createdAt: String(r.created_at),
    updatedAt: String(r.updated_at),
  }));
}

export function createTestCase(
  datasetId: string,
  input: Omit<TestCase, 'id' | 'datasetId' | 'createdAt' | 'updatedAt'>,
  actor = 'web-ui'
): TestCase {
  const db = getDb();
  const now = new Date().toISOString();
  const tc: TestCase = {
    ...input,
    id: `tc-${randomUUID().slice(0, 8)}`,
    datasetId,
    createdAt: now,
    updatedAt: now,
  };
  db.prepare(`
    INSERT INTO test_cases (
      id, dataset_id, title, category, system_prompt, user_prompt,
      tools_json, mock_responses_json, expected_trajectory_json, criteria_json,
      created_at, updated_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    tc.id,
    tc.datasetId,
    tc.title,
    tc.category,
    tc.systemPrompt,
    tc.userPrompt,
    JSON.stringify(tc.tools),
    JSON.stringify(tc.mockResponses),
    JSON.stringify(tc.expectedTrajectory),
    JSON.stringify(tc.criteria),
    tc.createdAt,
    tc.updatedAt
  );
  db.prepare('UPDATE datasets SET updated_at = ? WHERE id = ?').run(now, datasetId);
  logAudit('test_case.created', actor, 'test_case', tc.id, `Added test case "${tc.title}" (${tc.category}) to ${datasetId}.`);
  return tc;
}

export function deleteTestCase(datasetId: string, caseId: string, actor = 'web-ui'): boolean {
  const db = getDb();
  const info = db.prepare('DELETE FROM test_cases WHERE dataset_id = ? AND id = ?').run(datasetId, caseId);
  if (Number(info.changes) > 0) {
    db.prepare('UPDATE datasets SET updated_at = ? WHERE id = ?').run(new Date().toISOString(), datasetId);
    logAudit('test_case.deleted', actor, 'test_case', caseId, `Removed test case ${caseId} from ${datasetId}.`);
    return true;
  }
  return false;
}

// --- Gate Policies ---
export function listGatePolicies(): GatePolicy[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM gate_policies ORDER BY environment ASC').all() as Record<string, unknown>[];
  return rows.map((r) => ({
    environment: r.environment as EnvironmentName,
    minDeterministicPassRate: Number(r.min_deterministic_pass_rate),
    minHallucinationScore: Number(r.min_hallucination_score),
    minToneScore: Number(r.min_tone_score),
    minSafetyScore: Number(r.min_safety_score),
    maxLatencyMs: Number(r.max_latency_ms),
    maxCostUsd: Number(r.max_cost_usd),
    blockOnSafetyViolation: Boolean(r.block_on_safety_violation),
    requireHitlForRegressions: Boolean(r.require_hitl_for_regressions),
    updatedBy: String(r.updated_by),
    updatedAt: String(r.updated_at),
  }));
}

export function getGatePolicy(environment: EnvironmentName): GatePolicy {
  const policies = listGatePolicies();
  const found = policies.find((p) => p.environment === environment);
  if (found) return found;
  return SEED_POLICIES[0];
}

export function updateGatePolicy(policy: Omit<GatePolicy, 'updatedAt'>): GatePolicy {
  const db = getDb();
  const now = new Date().toISOString();
  db.prepare(`
    UPDATE gate_policies SET
      min_deterministic_pass_rate = ?,
      min_hallucination_score = ?,
      min_tone_score = ?,
      min_safety_score = ?,
      max_latency_ms = ?,
      max_cost_usd = ?,
      block_on_safety_violation = ?,
      require_hitl_for_regressions = ?,
      updated_by = ?,
      updated_at = ?
    WHERE environment = ?
  `).run(
    policy.minDeterministicPassRate,
    policy.minHallucinationScore,
    policy.minToneScore,
    policy.minSafetyScore,
    policy.maxLatencyMs,
    policy.maxCostUsd,
    policy.blockOnSafetyViolation ? 1 : 0,
    policy.requireHitlForRegressions ? 1 : 0,
    policy.updatedBy,
    now,
    policy.environment
  );
  logAudit(
    'policy.updated',
    policy.updatedBy,
    'gate_policy',
    policy.environment,
    `Updated ${policy.environment} release gate policy thresholds.`,
    policy as unknown as Record<string, unknown>
  );
  return { ...policy, updatedAt: now };
}

// --- Eval Runs & Results ---
function mapRunRow(r: Record<string, unknown>): EvalRun {
  return {
    id: String(r.id),
    name: String(r.name),
    datasetId: String(r.dataset_id),
    datasetVersion: String(r.dataset_version),
    environment: r.environment as EnvironmentName,
    mode: r.mode as RunMode,
    status: r.status as RunStatus,
    gateStatus: r.gate_status as GateStatus,
    baselineConfig: parseJson<ModelConfig>(r.baseline_config_json, { label: 'Baseline', model: 'gemini-2.0-flash', temperature: 0.2 }),
    candidateConfig: parseJson<ModelConfig>(r.candidate_config_json, { label: 'Candidate', model: 'gemini-2.5-flash', temperature: 0.2 }),
    summary: r.summary_json ? parseJson<EvalRunSummary | null>(r.summary_json, null) : null,
    gateEvaluation: r.gate_evaluation_json ? parseJson<GateEvaluation | null>(r.gate_evaluation_json, null) : null,
    triggeredBy: String(r.triggered_by),
    commitSha: r.commit_sha ? String(r.commit_sha) : null,
    errorMessage: r.error_message ? String(r.error_message) : null,
    createdAt: String(r.created_at),
    startedAt: r.started_at ? String(r.started_at) : null,
    completedAt: r.completed_at ? String(r.completed_at) : null,
  };
}

function mapResultRow(r: Record<string, unknown>): EvalResult {
  return {
    id: String(r.id),
    runId: String(r.run_id),
    testCaseId: String(r.test_case_id),
    testCaseTitle: String(r.test_case_title),
    category: r.category as EvalResult['category'],
    baselineTrace: parseJson(r.baseline_trace_json, {} as EvalResult['baselineTrace']),
    candidateTrace: parseJson(r.candidate_trace_json, {} as EvalResult['candidateTrace']),
    baselineDeterministic: parseJson(r.baseline_deterministic_json, {} as EvalResult['baselineDeterministic']),
    candidateDeterministic: parseJson(r.candidate_deterministic_json, {} as EvalResult['candidateDeterministic']),
    baselineJudge: parseJson(r.baseline_judge_json, {} as EvalResult['baselineJudge']),
    candidateJudge: parseJson(r.candidate_judge_json, {} as EvalResult['candidateJudge']),
    regressionFlagged: Boolean(r.regression_flagged),
    regressionReasons: parseJson<string[]>(r.regression_reasons_json, []),
    hitlStatus: r.hitl_status as HitlStatus,
    createdAt: String(r.created_at),
  };
}

export function listEvalRuns(): EvalRun[] {
  const db = getDb();
  const rows = db.prepare('SELECT * FROM eval_runs ORDER BY created_at DESC').all() as Record<string, unknown>[];
  return rows.map(mapRunRow);
}

export function getEvalRun(runId: string): EvalRun | null {
  const db = getDb();
  const row = db.prepare('SELECT * FROM eval_runs WHERE id = ?').get(runId) as Record<string, unknown> | undefined;
  return row ? mapRunRow(row) : null;
}

export function listRunResults(runId: string): EvalResult[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM eval_results WHERE run_id = ? ORDER BY regression_flagged DESC, created_at ASC')
    .all(runId) as Record<string, unknown>[];
  return rows.map(mapResultRow);
}

export function createEvalRun(input: {
  name: string;
  datasetId: string;
  datasetVersion: string;
  environment: EnvironmentName;
  mode: RunMode;
  baselineConfig: ModelConfig;
  candidateConfig: ModelConfig;
  triggeredBy: string;
  commitSha?: string | null;
}): EvalRun {
  const db = getDb();
  const id = `run-${randomUUID().slice(0, 8)}`;
  const now = new Date().toISOString();
  db.prepare(`
    INSERT INTO eval_runs (
      id, name, dataset_id, dataset_version, environment, mode, status, gate_status,
      baseline_config_json, candidate_config_json, summary_json, gate_evaluation_json,
      triggered_by, commit_sha, error_message, created_at, started_at, completed_at
    ) VALUES (?, ?, ?, ?, ?, ?, 'queued', 'pending', ?, ?, NULL, NULL, ?, ?, NULL, ?, NULL, NULL)
  `).run(
    id,
    input.name,
    input.datasetId,
    input.datasetVersion,
    input.environment,
    input.mode,
    JSON.stringify(input.baselineConfig),
    JSON.stringify(input.candidateConfig),
    input.triggeredBy,
    input.commitSha ?? null,
    now
  );

  logAudit('run.queued', input.triggeredBy, 'eval_run', id, `Queued A/B eval "${input.name}" (${input.environment}, ${input.mode} mode).`, {
    datasetId: input.datasetId,
    datasetVersion: input.datasetVersion,
    baselineModel: input.baselineConfig.model,
    candidateModel: input.candidateConfig.model,
  });

  return getEvalRun(id)!;
}

export function markRunStarted(runId: string): void {
  const db = getDb();
  db.prepare("UPDATE eval_runs SET status = 'running', started_at = ? WHERE id = ?").run(
    new Date().toISOString(),
    runId
  );
}

export function saveEvalResult(result: EvalResult): void {
  const db = getDb();
  db.prepare(`
    INSERT INTO eval_results (
      id, run_id, test_case_id, test_case_title, category,
      baseline_trace_json, candidate_trace_json,
      baseline_deterministic_json, candidate_deterministic_json,
      baseline_judge_json, candidate_judge_json,
      regression_flagged, regression_reasons_json, hitl_status, created_at
    ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    result.id,
    result.runId,
    result.testCaseId,
    result.testCaseTitle,
    result.category,
    JSON.stringify(result.baselineTrace),
    JSON.stringify(result.candidateTrace),
    JSON.stringify(result.baselineDeterministic),
    JSON.stringify(result.candidateDeterministic),
    JSON.stringify(result.baselineJudge),
    JSON.stringify(result.candidateJudge),
    result.regressionFlagged ? 1 : 0,
    JSON.stringify(result.regressionReasons),
    result.hitlStatus,
    result.createdAt
  );
}

export function markRunCompleted(
  runId: string,
  summary: EvalRunSummary,
  gateEvaluation: GateEvaluation,
  actor = 'worker'
): void {
  const db = getDb();
  db.prepare(`
    UPDATE eval_runs SET
      status = 'completed',
      gate_status = ?,
      summary_json = ?,
      gate_evaluation_json = ?,
      completed_at = ?
    WHERE id = ?
  `).run(
    gateEvaluation.status,
    JSON.stringify(summary),
    JSON.stringify(gateEvaluation),
    new Date().toISOString(),
    runId
  );
  logAudit(
    'run.completed',
    actor,
    'eval_run',
    runId,
    `Eval completed: gate ${gateEvaluation.status.toUpperCase()} (${summary.regressionsCount} regression(s) flagged).`,
    { gateStatus: gateEvaluation.status, summary }
  );
}

export function markRunFailed(runId: string, errorMessage: string): void {
  const db = getDb();
  db.prepare(`
    UPDATE eval_runs SET status = 'failed', gate_status = 'fail', error_message = ?, completed_at = ?
    WHERE id = ?
  `).run(errorMessage, new Date().toISOString(), runId);
  logAudit('run.failed', 'worker', 'eval_run', runId, `Eval run failed: ${errorMessage}`);
}

// --- HITL Reviews ---
export function listHitlReviews(runId?: string): HitlReview[] {
  const db = getDb();
  const baseQuery = `
    SELECT h.*, er.test_case_title, r.name AS run_name
    FROM hitl_reviews h
    LEFT JOIN eval_results er ON h.result_id = er.id
    LEFT JOIN eval_runs r ON h.run_id = r.id
  `;
  const rows = runId
    ? (db.prepare(`${baseQuery} WHERE h.run_id = ? ORDER BY h.created_at DESC`).all(runId) as Record<string, unknown>[])
    : (db.prepare(`${baseQuery} ORDER BY h.created_at DESC`).all() as Record<string, unknown>[]);
  return rows.map((r) => ({
    id: String(r.id),
    runId: String(r.run_id),
    resultId: r.result_id ? String(r.result_id) : null,
    reviewer: String(r.reviewer),
    decision: r.decision as HitlDecision,
    comment: String(r.comment),
    createdAt: String(r.created_at),
    testCaseTitle: r.test_case_title ? String(r.test_case_title) : undefined,
    runName: r.run_name ? String(r.run_name) : undefined,
  }));
}

export function listPendingHitlItems(): Array<EvalResult & { runName: string; environment: EnvironmentName; candidateModel: string }> {
  const db = getDb();
  const rows = db
    .prepare(`
      SELECT er.*, r.name AS run_name, r.environment, r.candidate_config_json
      FROM eval_results er
      JOIN eval_runs r ON er.run_id = r.id
      WHERE er.regression_flagged = 1
      ORDER BY CASE WHEN er.hitl_status = 'pending' THEN 0 ELSE 1 END, er.created_at DESC
    `)
    .all() as Record<string, unknown>[];
  return rows.map((r) => {
    const cand = parseJson<ModelConfig>(r.candidate_config_json, { label: 'Candidate', model: 'gemini-2.5-flash', temperature: 0.2 });
    return {
      ...mapResultRow(r),
      runName: String(r.run_name),
      environment: r.environment as EnvironmentName,
      candidateModel: cand.model,
    };
  });
}

export function submitHitlReview(input: {
  runId: string;
  resultId?: string | null;
  reviewer: string;
  decision: HitlDecision;
  comment: string;
}): { review: HitlReview; run: EvalRun } {
  const db = getDb();
  const run = getEvalRun(input.runId);
  if (!run) throw new Error(`Eval run ${input.runId} not found`);

  const now = new Date().toISOString();
  const review: HitlReview = {
    id: `rev-${randomUUID().slice(0, 8)}`,
    runId: input.runId,
    resultId: input.resultId ?? null,
    reviewer: input.reviewer,
    decision: input.decision,
    comment: input.comment,
    createdAt: now,
  };

  db.prepare(`
    INSERT INTO hitl_reviews (id, run_id, result_id, reviewer, decision, comment, created_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(review.id, review.runId, review.resultId, review.reviewer, review.decision, review.comment, review.createdAt);

  if (input.resultId && (input.decision === 'approved' || input.decision === 'rejected')) {
    db.prepare('UPDATE eval_results SET hitl_status = ? WHERE id = ? AND run_id = ?').run(
      input.decision,
      input.resultId,
      input.runId
    );
  }

  // Recompute summary pending count & gate evaluation
  const results = listRunResults(input.runId);
  const summary = buildRunSummary(results);
  const policy = getGatePolicy(run.environment);
  let gateEval = evaluateGatePolicy(policy, summary);
  let nextGateStatus: GateStatus = gateEval.status;

  if (input.decision === 'gate_override_pass') {
    nextGateStatus = 'override_pass';
    gateEval = {
      ...gateEval,
      passed: true,
      status: 'override_pass',
      summary: `Release gate manually OVERRIDDEN to PASS by ${input.reviewer}: ${input.comment}`,
    };
  } else if (input.decision === 'gate_override_fail') {
    nextGateStatus = 'override_fail';
    gateEval = {
      ...gateEval,
      passed: false,
      status: 'override_fail',
      summary: `Release gate manually OVERRIDDEN to FAIL by ${input.reviewer}: ${input.comment}`,
    };
  } else if (summary.pendingHitlCount === 0 && results.some((r) => r.hitlStatus === 'rejected')) {
    nextGateStatus = 'fail';
    gateEval = {
      ...gateEval,
      passed: false,
      status: 'fail',
      summary: `Blocked: reviewer rejected one or more flagged regressions.`,
    };
  }

  db.prepare(`
    UPDATE eval_runs SET summary_json = ?, gate_evaluation_json = ?, gate_status = ? WHERE id = ?
  `).run(JSON.stringify(summary), JSON.stringify(gateEval), nextGateStatus, input.runId);

  logAudit(
    input.decision.startsWith('gate_override') ? 'gate.overridden' : 'hitl.reviewed',
    input.reviewer,
    'eval_run',
    input.runId,
    `HITL decision "${input.decision}" by ${input.reviewer}: ${input.comment}`,
    { resultId: input.resultId ?? null, nextGateStatus }
  );

  return { review, run: getEvalRun(input.runId)! };
}
