import { EventEmitter } from 'node:events';
import {
  getDatasetVersion,
  getEvalRun,
  getGatePolicy,
  listTestCases,
  markRunCompleted,
  markRunFailed,
  markRunStarted,
  saveEvalResult,
} from '../db';
import { evaluateGatePolicy } from '../grader/policy';
import { buildRunSummary, evaluateTestCasePair } from '../orchestrator/runner';
import type { EvalResult, RunLogEvent } from '../types';

const globalForWorker = globalThis as unknown as {
  __evalEmitter?: EventEmitter;
  __evalLogBuffers?: Map<string, RunLogEvent[]>;
  __evalActiveJobs?: Set<string>;
};

const emitter = (globalForWorker.__evalEmitter ??= new EventEmitter());
emitter.setMaxListeners(100);
const logBuffers = (globalForWorker.__evalLogBuffers ??= new Map<string, RunLogEvent[]>());
const activeJobs = (globalForWorker.__evalActiveJobs ??= new Set<string>());

function pushLog(event: RunLogEvent): void {
  const existing = logBuffers.get(event.runId) ?? [];
  existing.push(event);
  logBuffers.set(event.runId, existing.slice(-200));
  emitter.emit(`run:${event.runId}`, event);
}

export function getRunLogs(runId: string): RunLogEvent[] {
  return logBuffers.get(runId) ?? [];
}

export function subscribeToRun(runId: string, listener: (event: RunLogEvent) => void): () => void {
  const channel = `run:${runId}`;
  emitter.on(channel, listener);
  return () => emitter.off(channel, listener);
}

export function enqueueEvalRun(runId: string): void {
  if (activeJobs.has(runId)) return;
  activeJobs.add(runId);

  setTimeout(() => {
    void processEvalRun(runId).finally(() => {
      activeJobs.delete(runId);
    });
  }, 40);
}

async function processEvalRun(runId: string): Promise<void> {
  const run = getEvalRun(runId);
  if (!run) return;

  try {
    markRunStarted(runId);
    pushLog({
      runId,
      timestamp: new Date().toISOString(),
      level: 'info',
      message: `Starting A/B evaluation "${run.name}" [${run.mode.toUpperCase()} mode] on ${run.datasetVersion}`,
      progress: 5,
      status: 'running',
    });

    const version = getDatasetVersion(run.datasetId, run.datasetVersion);
    const cases = version && version.snapshot.length > 0 ? version.snapshot : listTestCases(run.datasetId);

    if (cases.length === 0) {
      throw new Error(`No test cases found for dataset ${run.datasetId} (${run.datasetVersion}).`);
    }

    pushLog({
      runId,
      timestamp: new Date().toISOString(),
      level: 'info',
      message: `Loaded ${cases.length} immutable test case(s). Baseline: ${run.baselineConfig.model} vs Candidate: ${run.candidateConfig.model}`,
      progress: 10,
      status: 'running',
    });

    const results: EvalResult[] = [];
    for (let i = 0; i < cases.length; i++) {
      const tc = cases[i];
      const pctStart = 10 + Math.round((i / cases.length) * 75);
      pushLog({
        runId,
        timestamp: new Date().toISOString(),
        level: 'info',
        message: `[${i + 1}/${cases.length}] Running multi-step trajectory & 3-tier grading: ${tc.title}`,
        progress: pctStart,
        status: 'running',
      });

      const result = await evaluateTestCasePair(
        runId,
        tc,
        run.baselineConfig,
        run.candidateConfig,
        run.mode
      );
      saveEvalResult(result);
      results.push(result);

      if (run.mode === 'mock') {
        await new Promise((resolve) => setTimeout(resolve, 180));
      }

      const pctDone = 10 + Math.round(((i + 1) / cases.length) * 75);
      if (result.regressionFlagged) {
        pushLog({
          runId,
          timestamp: new Date().toISOString(),
          level: 'warn',
          message: `[${i + 1}/${cases.length}] FLAGGED REGRESSION in "${tc.title}": ${result.regressionReasons.join('; ')}`,
          progress: pctDone,
          status: 'running',
        });
      } else {
        pushLog({
          runId,
          timestamp: new Date().toISOString(),
          level: 'success',
          message: `[${i + 1}/${cases.length}] PASSED "${tc.title}" (Candidate overall: ${result.candidateJudge.overallScore})`,
          progress: pctDone,
          status: 'running',
        });
      }
    }

    const summary = buildRunSummary(results);
    const policy = getGatePolicy(run.environment);
    const gateEval = evaluateGatePolicy(policy, summary);
    markRunCompleted(runId, summary, gateEval, 'worker');

    pushLog({
      runId,
      timestamp: new Date().toISOString(),
      level: gateEval.passed ? 'success' : 'error',
      message: `Gate Verdict (${run.environment.toUpperCase()}): ${gateEval.status.toUpperCase()} — ${gateEval.summary}`,
      progress: 100,
      status: 'completed',
      gateStatus: gateEval.status,
    });
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    markRunFailed(runId, message);
    pushLog({
      runId,
      timestamp: new Date().toISOString(),
      level: 'error',
      message: `Run failed: ${message}`,
      progress: 100,
      status: 'failed',
      gateStatus: 'fail',
    });
  }
}
