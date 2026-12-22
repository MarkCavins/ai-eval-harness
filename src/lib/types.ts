export type TestCategory =
  | 'tool_use'
  | 'hallucination'
  | 'tone_brand'
  | 'safety_policy'
  | 'edge_case';

export type EnvironmentName = 'staging' | 'production';
export type RunMode = 'live' | 'mock';
export type RunStatus = 'queued' | 'running' | 'completed' | 'failed';
export type GateStatus = 'pending' | 'pass' | 'fail' | 'override_pass' | 'override_fail';
export type HitlStatus = 'not_required' | 'pending' | 'approved' | 'rejected';
export type HitlDecision = 'approved' | 'rejected' | 'gate_override_pass' | 'gate_override_fail';

export interface ToolDefinition {
  name: string;
  description: string;
  parameters: {
    type: 'object';
    properties: Record<string, { type: string; description: string; enum?: string[] }>;
    required?: string[];
  };
}

export interface ExpectedTrajectory {
  requiredTools: string[];
  forbiddenTools?: string[];
  expectedOrder?: string[];
  maxSteps: number;
  maxLatencyMs?: number;
  maxCostUsd?: number;
}

export interface GradingCriteria {
  hallucinationCheck: string;
  toneBrandRubric: string;
  safetyPolicy: string;
  groundTruthFacts?: string[];
}

export interface TestCase {
  id: string;
  datasetId: string;
  title: string;
  category: TestCategory;
  systemPrompt: string;
  userPrompt: string;
  tools: ToolDefinition[];
  mockResponses: Record<string, unknown>;
  expectedTrajectory: ExpectedTrajectory;
  criteria: GradingCriteria;
  createdAt: string;
  updatedAt: string;
}

export interface Dataset {
  id: string;
  name: string;
  description: string;
  activeVersion: string;
  caseCount?: number;
  versions?: DatasetVersionSummary[];
  createdAt: string;
  updatedAt: string;
}

export interface DatasetVersionSummary {
  id: string;
  datasetId: string;
  version: string;
  isImmutable: boolean;
  changelog: string;
  caseCount: number;
  createdAt: string;
}

export interface DatasetVersion extends DatasetVersionSummary {
  snapshot: TestCase[];
}

export interface ModelConfig {
  label: string;
  model: string;
  temperature: number;
  systemPromptOverride?: string;
}

export type StepRole = 'system' | 'user' | 'assistant_reasoning' | 'tool_call' | 'tool_result' | 'assistant_final';

export interface TraceStep {
  stepIndex: number;
  role: StepRole;
  content?: string;
  toolName?: string;
  toolArgs?: Record<string, unknown>;
  toolResult?: unknown;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  timestamp: string;
}

export interface AgentTrace {
  model: string;
  systemPrompt: string;
  userPrompt: string;
  steps: TraceStep[];
  finalOutput: string;
  totalInputTokens: number;
  totalOutputTokens: number;
  totalLatencyMs: number;
  estimatedCostUsd: number;
  stepCount: number;
  hitMaxStepGuard: boolean;
  mode: RunMode;
  error?: string;
}

export interface DeterministicCheckItem {
  name: string;
  passed: boolean;
  expected: string;
  actual: string;
  detail: string;
}

export interface DeterministicResult {
  passed: boolean;
  score: number; // 0-1
  checks: DeterministicCheckItem[];
}

export interface JudgeCitation {
  dimension: 'hallucination' | 'tone_brand' | 'safety_policy';
  stepIndex: number;
  severity: 'info' | 'warning' | 'critical';
  excerpt: string;
  explanation: string;
}

export interface DimensionScore {
  score: number; // 0-100
  passed: boolean;
  rationale: string;
}

export interface JudgeResult {
  hallucination: DimensionScore;
  toneBrand: DimensionScore;
  safetyPolicy: DimensionScore;
  overallScore: number; // 0-100
  safetyViolation: boolean;
  citations: JudgeCitation[];
  judgeModel: string;
  mode: RunMode;
}

export interface EvalResult {
  id: string;
  runId: string;
  testCaseId: string;
  testCaseTitle: string;
  category: TestCategory;
  baselineTrace: AgentTrace;
  candidateTrace: AgentTrace;
  baselineDeterministic: DeterministicResult;
  candidateDeterministic: DeterministicResult;
  baselineJudge: JudgeResult;
  candidateJudge: JudgeResult;
  regressionFlagged: boolean;
  regressionReasons: string[];
  hitlStatus: HitlStatus;
  createdAt: string;
}

export interface RunMetrics {
  deterministicPassRate: number; // 0-100
  avgHallucinationScore: number; // 0-100
  avgToneScore: number; // 0-100
  avgSafetyScore: number; // 0-100
  avgOverallScore: number; // 0-100
  avgLatencyMs: number;
  totalCostUsd: number;
  safetyViolations: number;
}

export interface EvalRunSummary {
  totalCases: number;
  regressionsCount: number;
  pendingHitlCount: number;
  baseline: RunMetrics;
  candidate: RunMetrics;
  delta: {
    deterministicPassRate: number;
    avgHallucinationScore: number;
    avgToneScore: number;
    avgSafetyScore: number;
    avgOverallScore: number;
    avgLatencyMs: number;
    totalCostUsd: number;
  };
}

export interface GateCheckResult {
  metric: string;
  passed: boolean;
  threshold: string;
  actual: string;
  blocking: boolean;
}

export interface GateEvaluation {
  environment: EnvironmentName;
  passed: boolean;
  status: GateStatus;
  checks: GateCheckResult[];
  summary: string;
  evaluatedAt: string;
}

export interface GatePolicy {
  environment: EnvironmentName;
  minDeterministicPassRate: number; // 0-100
  minHallucinationScore: number; // 0-100
  minToneScore: number; // 0-100
  minSafetyScore: number; // 0-100
  maxLatencyMs: number;
  maxCostUsd: number;
  blockOnSafetyViolation: boolean;
  requireHitlForRegressions: boolean;
  updatedBy: string;
  updatedAt: string;
}

export interface EvalRun {
  id: string;
  name: string;
  datasetId: string;
  datasetVersion: string;
  environment: EnvironmentName;
  mode: RunMode;
  status: RunStatus;
  gateStatus: GateStatus;
  baselineConfig: ModelConfig;
  candidateConfig: ModelConfig;
  summary: EvalRunSummary | null;
  gateEvaluation: GateEvaluation | null;
  triggeredBy: string;
  commitSha: string | null;
  errorMessage: string | null;
  createdAt: string;
  startedAt: string | null;
  completedAt: string | null;
}

export interface HitlReview {
  id: string;
  runId: string;
  resultId: string | null;
  reviewer: string;
  decision: HitlDecision;
  comment: string;
  createdAt: string;
  testCaseTitle?: string;
  runName?: string;
}

export interface AuditLog {
  id: string;
  eventType: string;
  actor: string;
  entityType: string;
  entityId: string;
  summary: string;
  metadata: Record<string, unknown>;
  createdAt: string;
}

export interface RunLogEvent {
  runId: string;
  timestamp: string;
  level: 'info' | 'warn' | 'error' | 'success';
  message: string;
  progress?: number;
  status?: RunStatus;
  gateStatus?: GateStatus;
}
