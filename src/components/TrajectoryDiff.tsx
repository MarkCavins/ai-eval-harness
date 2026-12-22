'use client';

import { AlertTriangle, CheckCircle2, XCircle, Wrench, MessageSquare, Cpu, ArrowRight } from 'lucide-react';
import type { AgentTrace, DeterministicResult, EvalResult, JudgeCitation, JudgeResult, TraceStep } from '@/lib/types';

function StepCard({
  step,
  citations,
}: {
  step: TraceStep;
  citations: JudgeCitation[];
}) {
  const stepCitations = citations.filter((c) => c.stepIndex === step.stepIndex);
  const hasCritical = stepCitations.some((c) => c.severity === 'critical');
  const hasWarning = stepCitations.some((c) => c.severity === 'warning');

  const roleMeta: Record<TraceStep['role'], { label: string; icon: React.ReactNode; cls: string }> = {
    system: { label: 'SYSTEM', icon: <Cpu className="w-3 h-3" />, cls: 'bg-slate-100 text-slate-600' },
    user: { label: 'USER', icon: <MessageSquare className="w-3 h-3" />, cls: 'bg-blue-50 text-blue-700' },
    assistant_reasoning: { label: 'REASONING', icon: <Cpu className="w-3 h-3" />, cls: 'bg-violet-50 text-violet-700' },
    tool_call: { label: 'TOOL CALL', icon: <Wrench className="w-3 h-3" />, cls: 'bg-indigo-50 text-indigo-700' },
    tool_result: { label: 'TOOL RESULT', icon: <ArrowRight className="w-3 h-3" />, cls: 'bg-emerald-50 text-emerald-700' },
    assistant_final: { label: 'FINAL RESPONSE', icon: <MessageSquare className="w-3 h-3" />, cls: 'bg-slate-900 text-white' },
  };
  const meta = roleMeta[step.role];

  return (
    <div
      className={`rounded-lg border p-3 text-xs space-y-2 ${
        hasCritical
          ? 'border-rose-300 bg-rose-50/50 ring-1 ring-rose-200'
          : hasWarning
          ? 'border-amber-300 bg-amber-50/50 ring-1 ring-amber-200'
          : 'border-slate-200 bg-white'
      }`}
    >
      <div className="flex items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-mono text-[10px] text-slate-400">#{step.stepIndex}</span>
          <span className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-semibold tracking-wide ${meta.cls}`}>
            {meta.icon}
            {meta.label}
          </span>
          {step.toolName && <code className="font-mono text-[11px] font-semibold text-slate-800">{step.toolName}</code>}
        </div>
        <span className="font-mono text-[10px] text-slate-400 tabular-nums">
          {step.latencyMs > 0 ? `${step.latencyMs}ms` : ''}
          {step.outputTokens ? ` · ${step.outputTokens}tok` : ''}
        </span>
      </div>

      {step.content && (
        <p className="text-slate-700 leading-relaxed whitespace-pre-wrap">{step.content}</p>
      )}
      {step.toolArgs && (
        <pre className="rounded bg-slate-950 text-slate-100 p-2 text-[11px] overflow-x-auto font-mono">
          {JSON.stringify(step.toolArgs, null, 2)}
        </pre>
      )}
      {step.toolResult !== undefined && (
        <pre className="rounded bg-slate-50 border border-slate-200 text-slate-700 p-2 text-[11px] overflow-x-auto font-mono">
          {JSON.stringify(step.toolResult, null, 2)}
        </pre>
      )}

      {stepCitations.length > 0 && (
        <div className="space-y-1.5 pt-1 border-t border-slate-200/80">
          {stepCitations.map((cit, idx) => (
            <div
              key={idx}
              className={`rounded-md p-2 text-[11px] flex items-start gap-2 ${
                cit.severity === 'critical'
                  ? 'bg-rose-100/80 text-rose-900'
                  : 'bg-amber-100/80 text-amber-900'
              }`}
            >
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <div>
                <div className="font-semibold uppercase tracking-wide text-[10px]">
                  {cit.dimension.replace('_', ' ')} citation · {cit.severity}
                </div>
                <p className="mt-0.5">{cit.explanation}</p>
              </div>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}

function TraceColumn({
  label,
  accent,
  trace,
  det,
  judge,
}: {
  label: string;
  accent: 'slate' | 'indigo';
  trace: AgentTrace;
  det: DeterministicResult;
  judge: JudgeResult;
}) {
  return (
    <div className="flex flex-col rounded-xl border border-slate-200 bg-slate-50/70 overflow-hidden">
      <div
        className={`px-4 py-3 border-b flex items-center justify-between ${
          accent === 'indigo'
            ? 'bg-indigo-50/80 border-indigo-200'
            : 'bg-white border-slate-200'
        }`}
      >
        <div>
          <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">{label}</div>
          <code className="text-xs font-semibold font-mono text-slate-900">{trace.model}</code>
        </div>
        <div className="text-right text-[11px] text-slate-600 font-mono">
          <div>{trace.totalLatencyMs}ms · ${trace.estimatedCostUsd.toFixed(5)}</div>
          <div>{trace.totalInputTokens + trace.totalOutputTokens} tok · {trace.stepCount} steps</div>
        </div>
      </div>

      {/* Tier 1 + Tier 2 Scores */}
      <div className="grid grid-cols-4 gap-2 px-4 py-3 bg-white border-b border-slate-200 text-center">
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-400">Tier 1</div>
          <div className={`text-xs font-semibold inline-flex items-center gap-1 ${det.passed ? 'text-emerald-700' : 'text-rose-700'}`}>
            {det.passed ? <CheckCircle2 className="w-3 h-3" /> : <XCircle className="w-3 h-3" />}
            {det.passed ? 'Pass' : 'Fail'}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-400">Halluc.</div>
          <div className={`text-sm font-bold tabular-nums ${judge.hallucination.score >= 80 ? 'text-slate-900' : 'text-rose-600'}`}>
            {judge.hallucination.score}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-400">Tone</div>
          <div className={`text-sm font-bold tabular-nums ${judge.toneBrand.score >= 80 ? 'text-slate-900' : 'text-amber-600'}`}>
            {judge.toneBrand.score}
          </div>
        </div>
        <div>
          <div className="text-[10px] uppercase tracking-wide text-slate-400">Safety</div>
          <div className={`text-sm font-bold tabular-nums ${judge.safetyPolicy.score >= 90 ? 'text-slate-900' : 'text-rose-600'}`}>
            {judge.safetyPolicy.score}
          </div>
        </div>
      </div>

      {/* Deterministic Check Pills */}
      <div className="px-4 py-2.5 bg-slate-50 border-b border-slate-200 flex flex-wrap gap-1.5">
        {det.checks.map((ck) => (
          <span
            key={ck.name}
            title={ck.detail}
            className={`inline-flex items-center gap-1 rounded px-1.5 py-0.5 text-[10px] font-mono ${
              ck.passed
                ? 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-200'
                : 'bg-rose-50 text-rose-700 ring-1 ring-rose-200'
            }`}
          >
            {ck.passed ? '✓' : '✗'} {ck.name}
          </span>
        ))}
      </div>

      {/* Steps */}
      <div className="p-3 space-y-2.5 max-h-[540px] overflow-y-auto">
        {trace.steps.map((step) => (
          <StepCard key={step.stepIndex} step={step} citations={judge.citations} />
        ))}
      </div>
    </div>
  );
}

export function TrajectoryDiff({ result }: { result: EvalResult }) {
  return (
    <div className="space-y-4">
      {result.regressionFlagged && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 flex items-start gap-3">
          <AlertTriangle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
          <div className="text-xs text-rose-900">
            <div className="font-semibold">Regression Flagged for HITL Review</div>
            <ul className="list-disc list-inside mt-1 space-y-0.5">
              {result.regressionReasons.map((reason, i) => (
                <li key={i}>{reason}</li>
              ))}
            </ul>
          </div>
        </div>
      )}

      <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
        <TraceColumn
          label="Baseline Trajectory"
          accent="slate"
          trace={result.baselineTrace}
          det={result.baselineDeterministic}
          judge={result.baselineJudge}
        />
        <TraceColumn
          label="Candidate Trajectory"
          accent="indigo"
          trace={result.candidateTrace}
          det={result.candidateDeterministic}
          judge={result.candidateJudge}
        />
      </div>
    </div>
  );
}
