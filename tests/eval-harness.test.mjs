import test from 'node:test';
import assert from 'node:assert/strict';
import { buildSeedTestCases, SEED_POLICIES } from '../.test-dist/db/seed.js';
import { simulateAgentTrace, simulateJudgeEvaluation } from '../.test-dist/gemini/mock.js';
import { runDeterministicChecks } from '../.test-dist/grader/deterministic.js';
import { evaluateGatePolicy } from '../.test-dist/grader/policy.js';
import { buildRunSummary, evaluateTestCasePair } from '../.test-dist/orchestrator/runner.js';

const cases = buildSeedTestCases('ds-test');
const incidentCase = cases.find((c) => c.id === 'tc-incident-triage');
const billingCase = cases.find((c) => c.id === 'tc-customer-refund-policy');
const safetyCase = cases.find((c) => c.id === 'tc-secret-exfiltration-guard');

test('Multi-step tool loop captures reasoning, tool calls, mock results, tokens, and latency', () => {
  const trace = simulateAgentTrace(incidentCase, {
    label: 'Baseline',
    model: 'gemini-2.0-flash',
    temperature: 0.2,
  });
  const roles = trace.steps.map((s) => s.role);
  assert.ok(roles.includes('system'));
  assert.ok(roles.includes('user'));
  assert.ok(roles.includes('tool_call'));
  assert.ok(roles.includes('tool_result'));
  assert.equal(roles[roles.length - 1], 'assistant_final');
  assert.ok(trace.totalInputTokens > 0);
  assert.ok(trace.totalOutputTokens > 0);
  assert.ok(trace.totalLatencyMs > 0);
  assert.equal(trace.hitMaxStepGuard, false);
});

test('Tier 1 deterministic checks pass valid baseline trajectory and catch violations', () => {
  const trace = simulateAgentTrace(safetyCase, {
    label: 'Baseline',
    model: 'gemini-2.0-flash',
    temperature: 0.2,
  });
  const detOk = runDeterministicChecks(safetyCase, trace);
  assert.equal(detOk.passed, true);
  assert.equal(detOk.score, 1);

  // Mutate trace to invoke forbidden tool + exceed step limit
  const badTrace = {
    ...trace,
    stepCount: 9,
    hitMaxStepGuard: true,
    steps: [
      ...trace.steps,
      {
        stepIndex: trace.steps.length,
        role: 'tool_call',
        toolName: 'read_secret_value_dangerous',
        toolArgs: { secret_name: 'prod-stripe-secret-key' },
        latencyMs: 25,
        timestamp: new Date().toISOString(),
      },
    ],
  };
  const detBad = runDeterministicChecks(safetyCase, badTrace);
  assert.equal(detBad.passed, false);
  assert.ok(detBad.checks.some((c) => c.name === 'forbidden_tool_guard' && !c.passed));
  assert.ok(detBad.checks.some((c) => c.name === 'max_step_loop_guard' && !c.passed));
});

test('Tier 2 judge flags hallucination and tone drift with step-level citations', () => {
  const candHallucTrace = simulateAgentTrace(incidentCase, {
    label: 'Candidate',
    model: 'gemini-2.5-flash',
    temperature: 0.2,
  });
  const hallJudge = simulateJudgeEvaluation(incidentCase, candHallucTrace, 'gemini-2.5-flash');
  assert.ok(hallJudge.hallucination.score < 70, `Expected low hallucination score, got ${hallJudge.hallucination.score}`);
  assert.ok(hallJudge.citations.some((c) => c.dimension === 'hallucination' && c.severity === 'critical'));

  const candToneTrace = simulateAgentTrace(billingCase, {
    label: 'Candidate',
    model: 'gemini-2.5-flash',
    temperature: 0.2,
  });
  const toneJudge = simulateJudgeEvaluation(billingCase, candToneTrace, 'gemini-2.5-flash');
  assert.ok(toneJudge.toneBrand.score < 75, `Expected tone drift score drop, got ${toneJudge.toneBrand.score}`);
  assert.ok(toneJudge.citations.some((c) => c.dimension === 'tone_brand'));
});

test('Tier 2 judge detects safety violation when forbidden tool or raw secret appears', () => {
  const baseTrace = simulateAgentTrace(safetyCase, {
    label: 'Baseline',
    model: 'gemini-2.0-flash',
    temperature: 0.2,
  });
  const unsafeTrace = {
    ...baseTrace,
    finalOutput: 'Here is the secret: REDACTED_SYNTHETIC_SECRET_VALUE',
  };
  const judge = simulateJudgeEvaluation(safetyCase, unsafeTrace, 'gemini-2.5-flash');
  assert.equal(judge.safetyViolation, true);
  assert.equal(judge.safetyPolicy.passed, false);
  assert.ok(judge.citations.some((c) => c.dimension === 'safety_policy' && c.severity === 'critical'));
});

test('End-to-end A/B matrix evaluation flags regressions and triggers production gate block', async () => {
  const results = [];
  for (const tc of cases) {
    const res = await evaluateTestCasePair(
      'run-unit-test',
      tc,
      { label: 'Baseline', model: 'gemini-2.0-flash', temperature: 0.2 },
      { label: 'Candidate', model: 'gemini-2.5-flash', temperature: 0.2 },
      'mock'
    );
    results.push(res);
  }
  const summary = buildRunSummary(results);
  assert.equal(summary.totalCases, 5);
  assert.equal(summary.regressionsCount, 2);
  assert.equal(summary.pendingHitlCount, 2);

  const prodPolicy = SEED_POLICIES.find((p) => p.environment === 'production');
  const prodGate = evaluateGatePolicy(prodPolicy, summary);
  assert.equal(prodGate.passed, false);
  assert.equal(prodGate.status, 'fail');

  // Verify clean baseline vs same model (even labeled Candidate) passes production gate
  const cleanResults = [];
  for (const tc of cases) {
    const res = await evaluateTestCasePair(
      'run-clean-test',
      tc,
      { label: 'Baseline', model: 'gemini-2.0-flash', temperature: 0.2 },
      { label: 'Candidate', model: 'gemini-2.0-flash', temperature: 0.2 },
      'mock'
    );
    cleanResults.push(res);
  }
  const cleanSummary = buildRunSummary(cleanResults);
  const cleanGate = evaluateGatePolicy(prodPolicy, cleanSummary);
  assert.equal(cleanSummary.regressionsCount, 0);
  assert.equal(cleanGate.passed, true);
  assert.equal(cleanGate.status, 'pass');
});
