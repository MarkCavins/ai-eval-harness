'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { Play, RefreshCw } from 'lucide-react';
import type { Dataset, EvalRun } from '@/lib/types';
import { GateBadge, RunStatusBadge, ScoreDelta } from '@/components/StatusBadge';
import { LaunchRunModal } from '@/components/LaunchRunModal';

export default function RunsPage() {
  const [runs, setRuns] = useState<EvalRun[]>([]);
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [modalOpen, setModalOpen] = useState(false);

  async function refresh() {
    const [rRes, dRes] = await Promise.all([
      fetch('/api/runs').then((r) => r.json()),
      fetch('/api/datasets').then((r) => r.json()),
    ]);
    setRuns(rRes.runs || []);
    setDatasets(dRes.datasets || []);
  }

  useEffect(() => {
    void refresh();
  }, []);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">A/B Evaluation Runs</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Model upgrade matrices comparing baseline vs. candidate Gemini configurations.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            onClick={() => void refresh()}
            className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-xs font-semibold text-slate-700"
          >
            <RefreshCw className="w-3.5 h-3.5" />
            Refresh
          </button>
          <button
            onClick={() => setModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
          >
            <Play className="w-3.5 h-3.5" />
            Launch A/B Eval
          </button>
        </div>
      </div>

      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wide text-[10px]">
              <tr>
                <th className="px-6 py-3 font-semibold">Run & Trigger</th>
                <th className="px-4 py-3 font-semibold">Model Matrix</th>
                <th className="px-4 py-3 font-semibold">Dataset / Env</th>
                <th className="px-4 py-3 font-semibold">Overall Δ</th>
                <th className="px-4 py-3 font-semibold">Status</th>
                <th className="px-4 py-3 font-semibold">Gate Verdict</th>
                <th className="px-6 py-3 font-semibold text-right">Diff Report</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {runs.map((run) => (
                <tr key={run.id} className="hover:bg-slate-50/80">
                  <td className="px-6 py-4">
                    <div className="font-semibold text-slate-900">{run.name}</div>
                    <div className="font-mono text-[11px] text-slate-400 mt-0.5">
                      {run.id} · {run.triggeredBy} · {run.mode}
                      {run.commitSha ? ` · ${run.commitSha}` : ''}
                    </div>
                  </td>
                  <td className="px-4 py-4 font-mono text-[11px]">
                    <div className="text-slate-600">base: {run.baselineConfig.model}</div>
                    <div className="text-indigo-700 font-semibold">cand: {run.candidateConfig.model}</div>
                  </td>
                  <td className="px-4 py-4">
                    <div className="font-mono text-[11px] text-slate-700">{run.datasetVersion}</div>
                    <span className="inline-block mt-0.5 rounded bg-slate-100 px-1.5 py-0.5 text-[10px] font-medium text-slate-600">
                      {run.environment}
                    </span>
                  </td>
                  <td className="px-4 py-4">
                    {run.summary ? (
                      <div>
                        <div className="font-semibold text-slate-900 tabular-nums">
                          {run.summary.candidate.avgOverallScore}
                        </div>
                        <ScoreDelta
                          base={run.summary.baseline.avgOverallScore}
                          cand={run.summary.candidate.avgOverallScore}
                        />
                      </div>
                    ) : (
                      '—'
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <RunStatusBadge status={run.status} />
                  </td>
                  <td className="px-4 py-4">
                    <GateBadge status={run.gateStatus} />
                  </td>
                  <td className="px-6 py-4 text-right">
                    <Link
                      href={`/runs/${run.id}`}
                      className="inline-flex items-center px-3 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-[11px] font-semibold"
                    >
                      Inspect Diff
                    </Link>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <LaunchRunModal open={modalOpen} onClose={() => setModalOpen(false)} datasets={datasets} />
    </div>
  );
}
