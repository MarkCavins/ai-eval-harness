'use client';

import Link from 'next/link';
import { useParams } from 'next/navigation';
import { useCallback, useEffect, useState } from 'react';
import {
  ArrowLeft,
  CheckCircle2,
  XCircle,
  Terminal,
  ShieldCheck,
  ShieldAlert,
  UserCheck,
  MessageSquare,
} from 'lucide-react';
import type { EvalResult, EvalRun, HitlDecision, HitlReview, RunLogEvent } from '@/lib/types';
import { CategoryBadge, GateBadge, HitlBadge, RunStatusBadge, ScoreDelta } from '@/components/StatusBadge';
import { TrajectoryDiff } from '@/components/TrajectoryDiff';

export default function RunDetailPage() {
  const params = useParams<{ id: string }>();
  const runId = params.id;

  const [run, setRun] = useState<EvalRun | null>(null);
  const [results, setResults] = useState<EvalResult[]>([]);
  const [reviews, setReviews] = useState<HitlReview[]>([]);
  const [selectedResultId, setSelectedResultId] = useState<string | null>(null);
  const [logs, setLogs] = useState<RunLogEvent[]>([]);
  const [progress, setProgress] = useState(0);

  // HITL form
  const [reviewer, setReviewer] = useState('sre-oncall');
  const [comment, setComment] = useState('');
  const [submittingReview, setSubmittingReview] = useState(false);
  const [reviewMsg, setReviewMsg] = useState<string | null>(null);

  const loadRun = useCallback(async () => {
    const res = await fetch(`/api/runs/${runId}`);
    if (!res.ok) return;
    const data = await res.json();
    setRun(data.run);
    setResults(data.results || []);
    setReviews(data.reviews || []);
    if (data.run?.status === 'completed' || data.run?.status === 'failed') {
      setProgress(100);
    }
    setSelectedResultId((prev) => {
      if (prev && (data.results || []).some((r: EvalResult) => r.id === prev)) return prev;
      return data.results?.[0]?.id ?? null;
    });
  }, [runId]);

  useEffect(() => {
    void loadRun();
  }, [loadRun]);

  // Attach SSE live stream for running/queued runs
  useEffect(() => {
    if (!runId) return;
    const es = new EventSource(`/api/runs/${runId}/stream`);
    es.onmessage = (evt) => {
      try {
        const payload: RunLogEvent = JSON.parse(evt.data);
        setLogs((prev) => {
          if (prev.some((p) => p.timestamp === payload.timestamp && p.message === payload.message)) {
            return prev;
          }
          return [...prev, payload].slice(-100);
        });
        if (typeof payload.progress === 'number') setProgress(payload.progress);
        if (payload.status === 'completed' || payload.status === 'failed') {
          void loadRun();
          es.close();
        }
      } catch {
        // ignore heartbeat
      }
    };
    es.onerror = () => {
      es.close();
    };
    return () => es.close();
  }, [runId, loadRun]);

  const selectedResult = results.find((r) => r.id === selectedResultId) ?? results[0] ?? null;

  async function handleReview(decision: HitlDecision, forResult: boolean) {
    if (!comment.trim()) {
      setReviewMsg('Please include an audit comment before submitting your decision.');
      return;
    }
    setSubmittingReview(true);
    setReviewMsg(null);
    try {
      const res = await fetch('/api/reviews', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          runId,
          resultId: forResult && selectedResult ? selectedResult.id : null,
          reviewer: reviewer.trim() || 'sre-reviewer',
          decision,
          comment: comment.trim(),
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to submit review');
      setComment('');
      setReviewMsg(`Recorded "${decision}" in immutable audit log.`);
      await loadRun();
    } catch (err) {
      setReviewMsg(err instanceof Error ? err.message : 'Error submitting review');
    } finally {
      setSubmittingReview(false);
    }
  }

  if (!run) {
    return (
      <div className="rounded-xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
        Loading evaluation run <code className="font-mono">{runId}</code>...
      </div>
    );
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="space-y-2">
        <Link href="/runs" className="inline-flex items-center gap-1 text-xs font-medium text-slate-500 hover:text-slate-900">
          <ArrowLeft className="w-3.5 h-3.5" /> Back to A/B Eval Runs
        </Link>
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="flex flex-wrap items-center gap-2.5">
              <h1 className="text-xl font-bold tracking-tight text-slate-900">{run.name}</h1>
              <RunStatusBadge status={run.status} />
              <GateBadge status={run.gateStatus} />
            </div>
            <p className="text-xs font-mono text-slate-500 mt-1">
              {run.id} · {run.baselineConfig.model} → {run.candidateConfig.model} · dataset {run.datasetVersion} · env: {run.environment} · mode: {run.mode}
            </p>
          </div>
        </div>
      </div>

      {/* Live SSE Log Console */}
      {(run.status === 'queued' || run.status === 'running' || logs.length > 0) && (
        <div className="rounded-xl bg-slate-950 border border-slate-800 overflow-hidden">
          <div className="px-4 py-2.5 border-b border-slate-800 flex items-center justify-between text-xs text-slate-300">
            <span className="inline-flex items-center gap-2 font-mono">
              <Terminal className="w-3.5 h-3.5 text-cyan-400" />
              Live Worker Stream (SSE)
            </span>
            <span className="font-mono text-slate-400 tabular-nums">{progress}%</span>
          </div>
          <div className="h-1 bg-slate-900 w-full">
            <div className="h-full bg-indigo-500 transition-all duration-300" style={{ width: `${progress}%` }} />
          </div>
          <div className="p-3 max-h-36 overflow-y-auto font-mono text-[11px] space-y-1">
            {logs.map((log, i) => (
              <div
                key={i}
                className={
                  log.level === 'error'
                    ? 'text-rose-400'
                    : log.level === 'warn'
                    ? 'text-amber-300'
                    : log.level === 'success'
                    ? 'text-emerald-400'
                    : 'text-slate-300'
                }
              >
                <span className="text-slate-500">[{log.timestamp.slice(11, 19)}]</span> {log.message}
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Gate Policy Check Matrix */}
      {run.gateEvaluation && (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
          <div
            className={`px-5 py-3.5 border-b flex items-center justify-between gap-2 ${
              run.gateEvaluation.passed
                ? 'bg-emerald-50 border-emerald-100 text-emerald-900'
                : 'bg-rose-50 border-rose-100 text-rose-900'
            }`}
          >
            <div className="flex items-center gap-2 text-xs font-semibold">
              {run.gateEvaluation.passed ? (
                <ShieldCheck className="w-4 h-4 text-emerald-600" />
              ) : (
                <ShieldAlert className="w-4 h-4 text-rose-600" />
              )}
              <span>{run.gateEvaluation.summary}</span>
            </div>
            <span className="text-[11px] font-mono uppercase">{run.environment} policy</span>
          </div>
          <div className="grid grid-cols-2 md:grid-cols-4 gap-px bg-slate-100">
            {run.gateEvaluation.checks.map((ck) => (
              <div key={ck.metric} className="bg-white px-4 py-3 text-xs">
                <div className="flex items-center justify-between gap-1">
                  <span className="text-slate-500 truncate">{ck.metric}</span>
                  {ck.passed ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                  ) : (
                    <XCircle className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                  )}
                </div>
                <div className="mt-1 font-mono font-semibold text-slate-900">{ck.actual}</div>
                <div className="text-[10px] font-mono text-slate-400">Threshold: {ck.threshold}</div>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Case Selector + Side-by-Side Diff Viewer */}
      {results.length > 0 && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-start">
          {/* Test case list */}
          <div className="lg:col-span-3 rounded-xl bg-white border border-slate-200 overflow-hidden">
            <div className="px-4 py-3 border-b border-slate-100 text-xs font-semibold text-slate-700">
              Evaluated Cases ({results.length})
            </div>
            <div className="divide-y divide-slate-100">
              {results.map((res) => {
                const active = selectedResult?.id === res.id;
                return (
                  <button
                    key={res.id}
                    onClick={() => setSelectedResultId(res.id)}
                    className={`w-full text-left px-4 py-3 transition-colors ${
                      active ? 'bg-indigo-50/70 border-l-2 border-indigo-600' : 'hover:bg-slate-50'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-slate-900 leading-snug">{res.testCaseTitle}</span>
                    </div>
                    <div className="mt-1.5 flex items-center justify-between gap-2">
                      <HitlBadge status={res.hitlStatus} />
                      <ScoreDelta
                        base={res.baselineJudge.overallScore}
                        cand={res.candidateJudge.overallScore}
                      />
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Trajectory Diff & HITL Sign-Off */}
          <div className="lg:col-span-9 space-y-5">
            {selectedResult && (
              <>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-base font-semibold text-slate-900">{selectedResult.testCaseTitle}</h2>
                      <CategoryBadge category={selectedResult.category} />
                    </div>
                    <p className="text-xs text-slate-500 mt-0.5">
                      Judge: <code className="font-mono">{selectedResult.candidateJudge.judgeModel}</code> · Highlighted steps show exact failure citations.
                    </p>
                  </div>
                  <HitlBadge status={selectedResult.hitlStatus} />
                </div>

                <TrajectoryDiff result={selectedResult} />

                {/* HITL Review & Release Gate Override Panel */}
                <div className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
                  <div className="flex items-center gap-2">
                    <UserCheck className="w-4 h-4 text-indigo-600" />
                    <h3 className="text-sm font-semibold text-slate-900">Human-in-the-Loop (HITL) Review & Release Sign-Off</h3>
                  </div>

                  {reviewMsg && (
                    <div className="rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-800 text-xs px-3 py-2">
                      {reviewMsg}
                    </div>
                  )}

                  <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                    <div>
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Reviewer Name / Handle</label>
                      <input
                        value={reviewer}
                        onChange={(e) => setReviewer(e.target.value)}
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                      />
                    </div>
                    <div className="md:col-span-2">
                      <label className="block text-[11px] font-medium text-slate-600 mb-1">Audit Comment</label>
                      <input
                        value={comment}
                        onChange={(e) => setComment(e.target.value)}
                        placeholder="Document why this regression is accepted, rejected, or overridden for release..."
                        className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                      />
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center gap-2 pt-1">
                    <button
                      disabled={submittingReview}
                      onClick={() => void handleReview('approved', true)}
                      className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      Approve Case Regression
                    </button>
                    <button
                      disabled={submittingReview}
                      onClick={() => void handleReview('rejected', true)}
                      className="px-3.5 py-2 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold disabled:opacity-50"
                    >
                      Reject Case (Block)
                    </button>
                    <div className="h-5 w-px bg-slate-200 mx-1 hidden sm:block" />
                    <button
                      disabled={submittingReview}
                      onClick={() => void handleReview('gate_override_pass', false)}
                      className="px-3.5 py-2 rounded-lg border border-teal-300 bg-teal-50 hover:bg-teal-100 text-teal-800 text-xs font-semibold disabled:opacity-50"
                    >
                      Override Gate → PASS
                    </button>
                    <button
                      disabled={submittingReview}
                      onClick={() => void handleReview('gate_override_fail', false)}
                      className="px-3.5 py-2 rounded-lg border border-rose-300 bg-rose-50 hover:bg-rose-100 text-rose-800 text-xs font-semibold disabled:opacity-50"
                    >
                      Override Gate → BLOCK
                    </button>
                  </div>

                  {reviews.length > 0 && (
                    <div className="pt-3 border-t border-slate-100 space-y-2">
                      <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-400 flex items-center gap-1.5">
                        <MessageSquare className="w-3 h-3" /> Recorded Review Audit History
                      </div>
                      {reviews.map((rev) => (
                        <div key={rev.id} className="rounded-lg bg-slate-50 border border-slate-100 px-3 py-2 text-xs flex items-start justify-between gap-3">
                          <div>
                            <span className="font-semibold text-slate-800">{rev.reviewer}</span>{' '}
                            <code className="font-mono text-[10px] rounded bg-slate-200/70 px-1.5 py-0.5 text-slate-700">
                              {rev.decision}
                            </code>
                            {rev.testCaseTitle && (
                              <span className="text-slate-500"> on {rev.testCaseTitle}</span>
                            )}
                            <p className="text-slate-600 mt-0.5">{rev.comment}</p>
                          </div>
                          <span className="text-[10px] font-mono text-slate-400 whitespace-nowrap">
                            {new Date(rev.createdAt).toLocaleString()}
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
