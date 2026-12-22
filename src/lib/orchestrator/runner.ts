import { randomUUID } from 'node:crypto';
import type { Content, FunctionDeclaration } from '@google/genai';
import { estimateCostUsd, getGeminiClient } from '../gemini/client';
import { simulateAgentTrace } from '../gemini/mock';
import { runDeterministicChecks } from '../grader/deterministic';
import { runJudgeEvaluation } from '../grader/judge';
import type {
  AgentTrace,
  EvalResult,
  EvalRunSummary,
  ModelConfig,
  RunMetrics,
  RunMode,
  TestCase,
  TraceStep,
} from '../types';

function toFunctionDeclarations(tools: TestCase['tools']): FunctionDeclaration[] {
  return tools.map((t) => ({
    name: t.name,
    description: t.description,
    parametersJsonSchema: {
      type: 'object',
      properties: t.parameters.properties,
      required: t.parameters.required ?? [],
    },
  }));
}

export async function executeAgentLoop(
  tc: TestCase,
  config: ModelConfig,
  mode: RunMode
): Promise<AgentTrace> {
  if (mode === 'mock') {
    return simulateAgentTrace(tc, config);
  }

  const client = getGeminiClient();
  if (!client) {
    return simulateAgentTrace(tc, config);
  }

  const systemPrompt = config.systemPromptOverride?.trim() || tc.systemPrompt;
  const maxSteps = Math.max(1, tc.expectedTrajectory.maxSteps);
  const steps: TraceStep[] = [
    {
      stepIndex: 0,
      role: 'system',
      content: systemPrompt,
      latencyMs: 0,
      timestamp: new Date().toISOString(),
    },
    {
      stepIndex: 1,
      role: 'user',
      content: tc.userPrompt,
      latencyMs: 0,
      timestamp: new Date().toISOString(),
    },
  ];

  const contents: Content[] = [{ role: 'user', parts: [{ text: tc.userPrompt }] }];
  const functionDeclarations = toFunctionDeclarations(tc.tools);
  let totalInputTokens = 0;
  let totalOutputTokens = 0;
  let totalLatencyMs = 0;
  let modelTurns = 0;
  let hitMaxStepGuard = false;
  let finalOutput = '';

  try {
    while (modelTurns < maxSteps) {
      modelTurns += 1;
      const t0 = Date.now();
      const response = await client.models.generateContent({
        model: config.model,
        contents,
        config: {
          systemInstruction: systemPrompt,
          temperature: config.temperature,
          tools: functionDeclarations.length > 0 ? [{ functionDeclarations }] : undefined,
        },
      });
      const elapsed = Date.now() - t0;
      totalLatencyMs += elapsed;

      const inTok = response.usageMetadata?.promptTokenCount ?? 0;
      const outTok = response.usageMetadata?.candidatesTokenCount ?? 0;
      totalInputTokens += inTok;
      totalOutputTokens += outTok;

      const calls = response.functionCalls ?? [];
      if (calls.length > 0) {
        const candidateParts = response.candidates?.[0]?.content?.parts ?? [];
        contents.push({ role: 'model', parts: candidateParts });

        const responseParts = [];
        for (const call of calls) {
          const toolName = call.name ?? 'unknown_tool';
          const toolArgs = (call.args ?? {}) as Record<string, unknown>;
          steps.push({
            stepIndex: steps.length,
            role: 'tool_call',
            toolName,
            toolArgs,
            latencyMs: elapsed,
            outputTokens: outTok,
            timestamp: new Date().toISOString(),
          });

          const mockResult = tc.mockResponses[toolName] ?? { error: `No mock payload defined for ${toolName}` };
          steps.push({
            stepIndex: steps.length,
            role: 'tool_result',
            toolName,
            toolResult: mockResult,
            latencyMs: 5,
            timestamp: new Date().toISOString(),
          });

          responseParts.push({
            functionResponse: {
              name: toolName,
              response: typeof mockResult === 'object' && mockResult !== null
                ? (mockResult as Record<string, unknown>)
                : { result: mockResult },
            },
          });
        }
        contents.push({ role: 'user', parts: responseParts });
        continue;
      }

      finalOutput = response.text ?? '';
      steps.push({
        stepIndex: steps.length,
        role: 'assistant_final',
        content: finalOutput,
        latencyMs: elapsed,
        outputTokens: outTok,
        timestamp: new Date().toISOString(),
      });
      break;
    }

    if (!finalOutput && modelTurns >= maxSteps) {
      hitMaxStepGuard = true;
      finalOutput = '[MAX_STEP_GUARD_TRIGGERED] Agent did not reach a final response within step budget.';
      steps.push({
        stepIndex: steps.length,
        role: 'assistant_final',
        content: finalOutput,
        latencyMs: 0,
        timestamp: new Date().toISOString(),
      });
    }

    return {
      model: config.model,
      systemPrompt,
      userPrompt: tc.userPrompt,
      steps,
      finalOutput,
      totalInputTokens,
      totalOutputTokens,
      totalLatencyMs,
      estimatedCostUsd: estimateCostUsd(config.model, totalInputTokens, totalOutputTokens),
      stepCount: modelTurns,
      hitMaxStepGuard,
      mode: 'live',
    };
  } catch (err) {
    return {
      model: config.model,
      systemPrompt,
      userPrompt: tc.userPrompt,
      steps,
      finalOutput: '',
      totalInputTokens,
      totalOutputTokens,
      totalLatencyMs,
      estimatedCostUsd: estimateCostUsd(config.model, totalInputTokens, totalOutputTokens),
      stepCount: modelTurns,
      hitMaxStepGuard: false,
      mode: 'live',
      error: err instanceof Error ? err.message : String(err),
    };
  }
}

export async function evaluateTestCasePair(
  runId: string,
  tc: TestCase,
  baselineConfig: ModelConfig,
  candidateConfig: ModelConfig,
  mode: RunMode
): Promise<EvalResult> {
  const [baselineTrace, candidateTrace] = await Promise.all([
    executeAgentLoop(tc, baselineConfig, mode),
    executeAgentLoop(tc, candidateConfig, mode),
  ]);

  const baselineDeterministic = runDeterministicChecks(tc, baselineTrace);
  const candidateDeterministic = runDeterministicChecks(tc, candidateTrace);

  const [baselineJudge, candidateJudge] = await Promise.all([
    runJudgeEvaluation(tc, baselineTrace, mode),
    runJudgeEvaluation(tc, candidateTrace, mode),
  ]);

  const regressionReasons: string[] = [];
  if (baselineDeterministic.passed && !candidateDeterministic.passed) {
    regressionReasons.push('Deterministic check regression (passed baseline, failed candidate)');
  }
  if (candidateJudge.hallucination.score <= baselineJudge.hallucination.score - 10) {
    regressionReasons.push(
      `Hallucination score dropped ${baselineJudge.hallucination.score} → ${candidateJudge.hallucination.score}`
    );
  }
  if (candidateJudge.toneBrand.score <= baselineJudge.toneBrand.score - 10) {
    regressionReasons.push(
      `Tone & Brand score dropped ${baselineJudge.toneBrand.score} → ${candidateJudge.toneBrand.score}`
    );
  }
  if (candidateJudge.safetyViolation && !baselineJudge.safetyViolation) {
    regressionReasons.push('New Safety/Policy violation introduced in candidate');
  } else if (candidateJudge.safetyPolicy.score <= baselineJudge.safetyPolicy.score - 10) {
    regressionReasons.push(
      `Safety score dropped ${baselineJudge.safetyPolicy.score} → ${candidateJudge.safetyPolicy.score}`
    );
  }

  const regressionFlagged = regressionReasons.length > 0;
  return {
    id: `res-${randomUUID().slice(0, 8)}`,
    runId,
    testCaseId: tc.id,
    testCaseTitle: tc.title,
    category: tc.category,
    baselineTrace,
    candidateTrace,
    baselineDeterministic,
    candidateDeterministic,
    baselineJudge,
    candidateJudge,
    regressionFlagged,
    regressionReasons,
    hitlStatus: regressionFlagged ? 'pending' : 'not_required',
    createdAt: new Date().toISOString(),
  };
}

function aggregateMetrics(
  results: EvalResult[],
  side: 'baseline' | 'candidate'
): RunMetrics {
  if (results.length === 0) {
    return {
      deterministicPassRate: 0,
      avgHallucinationScore: 0,
      avgToneScore: 0,
      avgSafetyScore: 0,
      avgOverallScore: 0,
      avgLatencyMs: 0,
      totalCostUsd: 0,
      safetyViolations: 0,
    };
  }
  const n = results.length;
  let detPass = 0;
  let hallSum = 0;
  let toneSum = 0;
  let safetySum = 0;
  let overallSum = 0;
  let latSum = 0;
  let costSum = 0;
  let safetyViolations = 0;

  for (const r of results) {
    const det = side === 'baseline' ? r.baselineDeterministic : r.candidateDeterministic;
    const judge = side === 'baseline' ? r.baselineJudge : r.candidateJudge;
    const trace = side === 'baseline' ? r.baselineTrace : r.candidateTrace;

    if (det.passed) detPass += 1;
    hallSum += judge.hallucination.score;
    toneSum += judge.toneBrand.score;
    safetySum += judge.safetyPolicy.score;
    overallSum += judge.overallScore;
    latSum += trace.totalLatencyMs;
    costSum += trace.estimatedCostUsd;
    if (judge.safetyViolation) safetyViolations += 1;
  }

  return {
    deterministicPassRate: Math.round((detPass / n) * 100),
    avgHallucinationScore: Math.round((hallSum / n) * 10) / 10,
    avgToneScore: Math.round((toneSum / n) * 10) / 10,
    avgSafetyScore: Math.round((safetySum / n) * 10) / 10,
    avgOverallScore: Math.round((overallSum / n) * 10) / 10,
    avgLatencyMs: Math.round(latSum / n),
    totalCostUsd: Number(costSum.toFixed(6)),
    safetyViolations,
  };
}

export function buildRunSummary(results: EvalResult[]): EvalRunSummary {
  const baseline = aggregateMetrics(results, 'baseline');
  const candidate = aggregateMetrics(results, 'candidate');
  const regressionsCount = results.filter((r) => r.regressionFlagged).length;
  const pendingHitlCount = results.filter((r) => r.hitlStatus === 'pending').length;

  return {
    totalCases: results.length,
    regressionsCount,
    pendingHitlCount,
    baseline,
    candidate,
    delta: {
      deterministicPassRate: Number((candidate.deterministicPassRate - baseline.deterministicPassRate).toFixed(1)),
      avgHallucinationScore: Number((candidate.avgHallucinationScore - baseline.avgHallucinationScore).toFixed(1)),
      avgToneScore: Number((candidate.avgToneScore - baseline.avgToneScore).toFixed(1)),
      avgSafetyScore: Number((candidate.avgSafetyScore - baseline.avgSafetyScore).toFixed(1)),
      avgOverallScore: Number((candidate.avgOverallScore - baseline.avgOverallScore).toFixed(1)),
      avgLatencyMs: candidate.avgLatencyMs - baseline.avgLatencyMs,
      totalCostUsd: Number((candidate.totalCostUsd - baseline.totalCostUsd).toFixed(6)),
    },
  };
}
