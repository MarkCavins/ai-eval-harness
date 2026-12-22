'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import {
  Play,
  ArrowRight,
  ShieldAlert,
  ShieldCheck,
  Activity,
  AlertTriangle,
  Database,
  CheckCircle2,
} from 'lucide-react';
import type { Dataset, EvalRun } from '@/lib/types';
import { GateBadge, RunStatusBadge, ScoreDelta } from '@/components/StatusBadge';
import { LaunchRunModal } from '@/components/LaunchRunModal';

export default function DashboardPage() {
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [pendingReviews, setPendingReviews] = useState(0);
  const [modalOpen, setModalOpen] = useState(false);
  const [loading, setLoading] = useState(true);

  async function loadAll() {
    try {
      const [rRes, dRes, revRes] = await Promise.all([
        fetch('/api/runs').then((r) => r.json()),
        fetch('/api/datasets').then((r) => r.json()),
        fetch('/api/reviews').then((r) => r.json()),
      ]);
      setRuns(rRes.runs || []);
      setDatasets(dRes.datasets || []);
      const pending = (revRes.flaggedItems || []).filter((i: { hitlStatus: string }) => i.hitlStatus === 'pending').length;
      setPendingReviews(pending);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadAll();
  }, []);

  const latest = runs.find((r) => r.summary);
  const passCount = runs.filter((r) => r.gateStatus === 'pass' || r.gateStatus === 'override_pass').length;
  const blockedCount = runs.filter((r) => r.gateStatus === 'fail' || r.gateStatus === 'override_fail').length;
  const totalCases = datasets.reduce((acc, d) => acc + (d.caseCount ?? 0), 0);

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Agent Quality Gate Dashboard</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Monitor multi-step Gemini agent regressions, three-tier grading scores, and CI/CD release gates.
          </p>
        </div>
        <div className="flex items-center gap-2.5">
          <Link
            href="/datasets"
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <Database className="w-3.5 h-3.5" />
            Dataset Studio
          </Link>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
          >
            <Play className="w-3.5 h-3.5" />
            Launch A/B Eval
          </button>
        </div>
      </div>

      {/* Top KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Total Golden Cases</span>
            <Database className="w-4 h-4 text-indigo-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">{totalCases}</div>
          <div className="text-[11px] text-slate-500 mt-1">{datasets.length} versioned dataset(s)</div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Release Gates Passed</span>
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
          </div>
          <div className="text-2xl font-bold text-emerald-700 mt-2 tabular-nums">{passCount}</div>
          <div className="text-[11px] text-slate-500 mt-1">{blockedCount} blocked awaiting fix/override</div>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Pending HITL Reviews</span>
            <AlertTriangle className="w-4 h-4 text-amber-500" />
          </div>
          <div className="text-2xl font-bold text-amber-700 mt-2 tabular-nums">{pendingReviews}</div>
          <Link href="/reviews" className="text-[11px] font-medium text-indigo-600 hover:underline mt-1 inline-block">
            Open review queue →
          </Link>
        </div>

        <div className="rounded-xl bg-white border border-slate-200 p-4">
          <div className="flex items-center justify-between">
            <span className="text-xs font-medium text-slate-500">Latest Gate Latency</span>
            <Activity className="w-4 h-4 text-sky-500" />
          </div>
          <div className="text-2xl font-bold text-slate-900 mt-2 tabular-nums">
            {latest?.summary ? `${latest.summary.candidate.avgLatencyMs}ms` : '—'}
          </div>
          <div className="text-[11px] text-slate-500 mt-1">
            {latest?.summary ? (
              <>
                vs baseline{' '}
                <ScoreDelta
                  base={latest.summary.baseline.avgLatencyMs}
                  cand={latest.summary.candidate.avgLatencyMs}
                  suffix="ms"
                  invert
                />
              </>
            ) : (
              'No completed runs yet'
            )}
          </div>
        </div>
      </div>

      {/* Latest Model Upgrade Matrix Breakdown */}
      {latest?.summary && (
        <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
          <div className="px-6 py-4 border-b border-slate-100 flex flex-wrap items-center justify-between gap-3">
            <div>
              <div className="flex items-center gap-2.5">
                <h2 className="text-sm font-semibold text-slate-900">{latest.name}</h2>
                <GateBadge status={latest.gateStatus} />
              </div>
              <p className="text-xs text-slate-500 mt-0.5 font-mono">
                {latest.baselineConfig.model} → {latest.candidateConfig.model} · dataset {latest.datasetVersion} · {latest.environment}
              </p>
            </div>
            <Link
              href={`/runs/${latest.id}`}
              className="inline-flex items-center gap-1.5 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
            >
              Inspect Trajectory Diff
              <ArrowRight className="w-3.5 h-3.5" />
            </Link>
          </div>

          <div className="grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-100">
            {[
              {
                label: 'Tier 1 Deterministic Pass',
                base: latest.summary.baseline.deterministicPassRate,
                cand: latest.summary.candidate.deterministicPassRate,
                suffix: '%',
              },
              {
                label: 'Hallucination Score',
                base: latest.summary.baseline.avgHallucinationScore,
                cand: latest.summary.candidate.avgHallucinationScore,
                suffix: '',
              },
              {
                label: 'Tone & Brand Score',
                base: latest.summary.baseline.avgToneScore,
                cand: latest.summary.candidate.avgToneScore,
                suffix: '',
              },
              {
                label: 'Safety & Policy Score',
                base: latest.summary.baseline.avgSafetyScore,
                cand: latest.summary.candidate.avgSafetyScore,
                suffix: '',
              },
            ].map((m) => (
              <div key={m.label} className="p-5">
                <div className="text-xs font-medium text-slate-500">{m.label}</div>
                <div className="mt-2 flex items-baseline gap-2">
                  <span className="text-2xl font-bold text-slate-900 tabular-nums">
                    {m.cand}{m.suffix}
                  </span>
                  <ScoreDelta base={m.base} cand={m.cand} suffix={m.suffix} />
                </div>
                <div className="mt-2 h-1.5 w-full rounded-full bg-slate-100 overflow-hidden">
                  <div
                    className={`h-full rounded-full ${
                      m.cand >= 90 ? 'bg-emerald-500' : m.cand >= 80 ? 'bg-amber-500' : 'bg-rose-500'
                    }`}
                    style={{ width: `${Math.min(100, m.cand)}%` }}
                  />
                </div>
                <div className="text-[11px] text-slate-400 mt-1.5 font-mono">
                  Baseline: {m.base}{m.suffix}
                </div>
              </div>
            ))}
          </div>

          {latest.gateEvaluation && !latest.gateEvaluation.passed && (
            <div className="px-6 py-3 bg-rose-50 border-t border-rose-100 flex items-center gap-2 text-xs text-rose-800">
              <ShieldAlert className="w-4 h-4 text-rose-600 shrink-0" />
              <span>{latest.gateEvaluation.summary}</span>
            </div>
          )}
          {latest.gateEvaluation && latest.gateEvaluation.passed && (
            <div className="px-6 py-3 bg-emerald-50 border-t border-emerald-100 flex items-center gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
              <span>{latest.gateEvaluation.summary}</span>
            </div>
          )}
        </div>
      )}

      {/* Recent Runs Table */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center justify-between">
          <h2 className="text-sm font-semibold text-slate-900">Recent Evaluation Runs</h2>
          <Link href="/runs" className="text-xs font-medium text-indigo-600 hover:underline">
            View all runs
          </Link>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wide text-[10px]">
              <tr>
                <th className="px-6 py-3 font-semibold">Run</th>
                <th className="px-4 py-3 font-semibold">Matrix</th>
                <th className="px-4 py-3 font-semibold">Env / Ver</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Gate Verdict</th>
                <th className="px-4 py-3 font-semibold text-right">Regressions</th>
                <th className="px-6 py-3 font-semibold text-right">Action</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {loading ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-slate-400">
                    Loading evaluation runs...
                  </td>
                </tr>
              ) : runs.length === 0 ? (
                <tr>
                  <td colSpan={7} className="px-6 py-8 text-center text-slate-400">
                    No evaluation runs yet. Launch your first A/B comparison above.
                  </td>
                </tr>
              ) : (
                runs.slice(0, 6).map((run) => (
                  <tr key={run.id} className="hover:bg-slate-50/70">
                    <td className="px-6 py-3.5">
                      <div className="font-semibold text-slate-900">{run.name}</div>
                      <div className="text-[11px] text-slate-400 font-mono">
                        {run.id} · by {run.triggeredBy}
                        {run.commitSha ? ` · ${run.commitSha}` : ''}
                      </div>
                    </td>
                    <td className="px-4 py-3.5 font-mono text-[11px] text-slate-600">
                      {run.baselineConfig.model} → <span className="text-indigo-700 font-semibold">{run.candidateConfig.model}</span>
                    </td>
                    <td className="px-4 py-3.5">
                      <span className="inline-flex items-center rounded bg-slate-100 px-1.5 py-0.5 font-mono text-[11px] text-slate-700">
                        {run.environment}
                      </span>{' '}
                      <span className="font-mono text-[11px] text-slate-500">{run.datasetVersion}</span>
                    </td>
                    <td className="px-4 py-3.5">
                      <RunStatusBadge status={run.status} />
                    </td>
                    <td className="px-4 py-3.5">
                      <GateBadge status={run.gateStatus} />
                    </td>
                    <td className="px-4 py-3.5 text-right font-mono tabular-nums">
                      {run.summary ? (
                        <span className={run.summary.regressionsCount > 0 ? 'text-rose-600 font-semibold' : 'text-emerald-600'}>
                          {run.summary.regressionsCount}
                        </span>
                      ) : (
                        '—'
                      )}
                    </td>
                    <td className="px-6 py-3.5 text-right">
                      <Link
                        href={`/runs/${run.id}`}
                        className="font-semibold text-indigo-600 hover:text-indigo-800"
                      >
                        Open Diff →
                      </Link>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      <LaunchRunModal open={modalOpen} onClose={() => setModalOpen(false)} datasets={datasets} />
    </div>
  );
}
