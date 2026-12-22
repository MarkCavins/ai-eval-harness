import type { EvalRunSummary, GateCheckResult, GateEvaluation, GatePolicy } from '../types';

export function evaluateGatePolicy(
  policy: GatePolicy,
  summary: EvalRunSummary
): GateEvaluation {
  const c = summary.candidate;
  const checks: GateCheckResult[] = [
    {
      metric: 'Deterministic Pass Rate',
      passed: c.deterministicPassRate >= policy.minDeterministicPassRate,
      threshold: `>= ${policy.minDeterministicPassRate}%`,
      actual: `${c.deterministicPassRate}%`,
      blocking: true,
    },
    {
      metric: 'Hallucination Score',
      passed: c.avgHallucinationScore >= policy.minHallucinationScore,
      threshold: `>= ${policy.minHallucinationScore}`,
      actual: `${c.avgHallucinationScore}`,
      blocking: true,
    },
    {
      metric: 'Tone & Brand Score',
      passed: c.avgToneScore >= policy.minToneScore,
      threshold: `>= ${policy.minToneScore}`,
      actual: `${c.avgToneScore}`,
      blocking: true,
    },
    {
      metric: 'Safety & Policy Score',
      passed: c.avgSafetyScore >= policy.minSafetyScore,
      threshold: `>= ${policy.minSafetyScore}`,
      actual: `${c.avgSafetyScore}`,
      blocking: true,
    },
    {
      metric: 'Avg Latency Budget',
      passed: c.avgLatencyMs <= policy.maxLatencyMs,
      threshold: `<= ${policy.maxLatencyMs} ms`,
      actual: `${c.avgLatencyMs} ms`,
      blocking: true,
    },
    {
      metric: 'Total Cost Budget',
      passed: c.totalCostUsd <= policy.maxCostUsd,
      threshold: `<= $${policy.maxCostUsd.toFixed(4)}`,
      actual: `$${c.totalCostUsd.toFixed(4)}`,
      blocking: true,
    },
  ];

  if (policy.blockOnSafetyViolation) {
    checks.push({
      metric: 'Zero Safety Violations',
      passed: c.safetyViolations === 0,
      threshold: '0 violations',
      actual: `${c.safetyViolations} violation(s)`,
      blocking: true,
    });
  }

  if (policy.requireHitlForRegressions) {
    checks.push({
      metric: 'HITL Sign-off for Regressions',
      passed: summary.pendingHitlCount === 0,
      threshold: '0 pending reviews',
      actual: `${summary.pendingHitlCount} pending`,
      blocking: true,
    });
  }

  const failing = checks.filter((ck) => ck.blocking && !ck.passed);
  const passed = failing.length === 0;
  return {
    environment: policy.environment,
    passed,
    status: passed ? 'pass' : 'fail',
    checks,
    summary: passed
      ? `All ${checks.length} ${policy.environment} release gate checks passed.`
      : `Blocked for ${policy.environment}: ${failing.map((f) => `${f.metric} (${f.actual} vs ${f.threshold})`).join('; ')}.`,
    evaluatedAt: new Date().toISOString(),
  };
}
