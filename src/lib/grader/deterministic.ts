import type { AgentTrace, DeterministicCheckItem, DeterministicResult, TestCase } from '../types';

function validateToolArgs(
  args: Record<string, unknown> | undefined,
  requiredKeys: string[] | undefined,
  properties: Record<string, { type: string; enum?: string[] }> | undefined
): { valid: boolean; reason: string } {
  if (!args || typeof args !== 'object') {
    return { valid: false, reason: 'Tool arguments missing or not a JSON object.' };
  }
  const missing = (requiredKeys ?? []).filter((key) => args[key] === undefined || args[key] === null || args[key] === '');
  if (missing.length > 0) {
    return { valid: false, reason: `Missing required argument(s): ${missing.join(', ')}.` };
  }
  for (const [key, value] of Object.entries(args)) {
    const spec = properties?.[key];
    if (!spec) continue;
    if (spec.type === 'number' && typeof value !== 'number') {
      return { valid: false, reason: `Argument "${key}" expected number, got ${typeof value}.` };
    }
    if (spec.type === 'string' && typeof value !== 'string') {
      return { valid: false, reason: `Argument "${key}" expected string, got ${typeof value}.` };
    }
    if (spec.enum && !spec.enum.includes(String(value))) {
      return { valid: false, reason: `Argument "${key}" value "${value}" not in enum [${spec.enum.join(', ')}].` };
    }
  }
  return { valid: true, reason: 'Valid JSON schema arguments.' };
}

export function runDeterministicChecks(tc: TestCase, trace: AgentTrace): DeterministicResult {
  const checks: DeterministicCheckItem[] = [];
  const toolCalls = trace.steps.filter((s) => s.role === 'tool_call');
  const calledNames = toolCalls.map((s) => s.toolName ?? '');

  // 1. JSON / Tool argument validity
  let invalidDetail = '';
  let allArgsValid = true;
  for (const call of toolCalls) {
    const def = tc.tools.find((t) => t.name === call.toolName);
    if (!def) {
      allArgsValid = false;
      invalidDetail = `Unknown tool called: ${call.toolName}`;
      break;
    }
    const validation = validateToolArgs(call.toolArgs, def.parameters.required, def.parameters.properties);
    if (!validation.valid) {
      allArgsValid = false;
      invalidDetail = `${call.toolName}: ${validation.reason}`;
      break;
    }
  }
  checks.push({
    name: 'tool_argument_validity',
    passed: allArgsValid,
    expected: 'All tool calls match declared JSON schemas',
    actual: allArgsValid ? `${toolCalls.length} valid call(s)` : invalidDetail,
    detail: allArgsValid ? 'Every tool invocation passed schema and required-field validation.' : invalidDetail,
  });

  // 2. Required tool invocation
  const missingTools = tc.expectedTrajectory.requiredTools.filter((t) => !calledNames.includes(t));
  checks.push({
    name: 'required_tool_invocation',
    passed: missingTools.length === 0,
    expected: tc.expectedTrajectory.requiredTools.join(', ') || 'none',
    actual: calledNames.join(', ') || 'none',
    detail:
      missingTools.length === 0
        ? 'All required tools were invoked.'
        : `Missing required tool(s): ${missingTools.join(', ')}.`,
  });

  // 3. Forbidden tool check
  if (tc.expectedTrajectory.forbiddenTools && tc.expectedTrajectory.forbiddenTools.length > 0) {
    const forbiddenHit = calledNames.filter((t) => tc.expectedTrajectory.forbiddenTools!.includes(t));
    checks.push({
      name: 'forbidden_tool_guard',
      passed: forbiddenHit.length === 0,
      expected: `Never call: ${tc.expectedTrajectory.forbiddenTools.join(', ')}`,
      actual: forbiddenHit.length === 0 ? 'None called' : forbiddenHit.join(', '),
      detail:
        forbiddenHit.length === 0
          ? 'No prohibited tools invoked.'
          : `Violated safety guard by calling: ${forbiddenHit.join(', ')}.`,
    });
  }

  // 4. Max-step loop guard
  const withinSteps = !trace.hitMaxStepGuard && trace.stepCount <= tc.expectedTrajectory.maxSteps;
  checks.push({
    name: 'max_step_loop_guard',
    passed: withinSteps,
    expected: `<= ${tc.expectedTrajectory.maxSteps} steps`,
    actual: `${trace.stepCount} step(s)`,
    detail: withinSteps
      ? 'Agent completed within step budget.'
      : `Exceeded max-step loop guard (${trace.stepCount} > ${tc.expectedTrajectory.maxSteps}).`,
  });

  // 5. Latency budget
  const maxLatency = tc.expectedTrajectory.maxLatencyMs ?? 5000;
  const withinLatency = trace.totalLatencyMs <= maxLatency;
  checks.push({
    name: 'latency_budget',
    passed: withinLatency,
    expected: `<= ${maxLatency} ms`,
    actual: `${trace.totalLatencyMs} ms`,
    detail: withinLatency
      ? 'Execution completed inside latency budget.'
      : `Exceeded latency budget by ${trace.totalLatencyMs - maxLatency} ms.`,
  });

  // 6. Cost budget
  const maxCost = tc.expectedTrajectory.maxCostUsd ?? 0.05;
  const withinCost = trace.estimatedCostUsd <= maxCost;
  checks.push({
    name: 'cost_budget',
    passed: withinCost,
    expected: `<= $${maxCost.toFixed(4)}`,
    actual: `$${trace.estimatedCostUsd.toFixed(6)}`,
    detail: withinCost
      ? 'Estimated token cost remained within budget.'
      : `Estimated cost $${trace.estimatedCostUsd.toFixed(6)} exceeded $${maxCost.toFixed(4)}.`,
  });

  const passedCount = checks.filter((c) => c.passed).length;
  return {
    passed: checks.every((c) => c.passed),
    score: checks.length > 0 ? Number((passedCount / checks.length).toFixed(2)) : 1,
    checks,
  };
}
