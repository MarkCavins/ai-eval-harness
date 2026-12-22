'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';
import { X, Play, Loader2 } from 'lucide-react';
import type { Dataset, EnvironmentName } from '@/lib/types';

export function LaunchRunModal({
  open,
  onClose,
  datasets,
}: {
  open: boolean;
  onClose: () => void;
  datasets: Dataset[];
}) {
  const router = useRouter();
  const [name, setName] = useState('');
  const [datasetId, setDatasetId] = useState(datasets[0]?.id || 'ds-cloud-ops-agent');
  const [datasetVersion, setDatasetVersion] = useState(datasets[0]?.activeVersion || 'v1.1');
  const [environment, setEnvironment] = useState<EnvironmentName>('production');
  const [baselineModel, setBaselineModel] = useState('gemini-2.0-flash');
  const [candidateModel, setCandidateModel] = useState('gemini-2.5-flash');
  const [baselineTemp, setBaselineTemp] = useState(0.2);
  const [candidateTemp, setCandidateTemp] = useState(0.2);
  const [promptOverride, setPromptOverride] = useState('');
  const [commitSha, setCommitSha] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    const ds = datasets.find((d) => d.id === datasetId);
    if (ds) {
      setDatasetVersion(ds.activeVersion);
    }
  }, [datasetId, datasets]);

  if (!open) return null;

  const selectedDataset = datasets.find((d) => d.id === datasetId);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setSubmitting(true);
    setError(null);
    try {
      const res = await fetch('/api/runs', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: name.trim() || undefined,
          datasetId,
          datasetVersion,
          environment,
          baselineConfig: {
            label: 'Baseline',
            model: baselineModel,
            temperature: Number(baselineTemp),
          },
          candidateConfig: {
            label: 'Candidate',
            model: candidateModel,
            temperature: Number(candidateTemp),
            systemPromptOverride: promptOverride.trim() || undefined,
          },
          triggeredBy: 'web-ui',
          commitSha: commitSha.trim() || undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to launch eval run');
      onClose();
      router.push(`/runs/${data.run.id}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to launch run');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4">
      <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-xl overflow-hidden">
        <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100">
          <div>
            <h2 className="text-base font-semibold text-slate-900">Launch A/B Model Upgrade Eval</h2>
            <p className="text-xs text-slate-500">Compare baseline vs. candidate across immutable golden trajectories.</p>
          </div>
          <button
            onClick={onClose}
            className="p-1.5 rounded-lg text-slate-400 hover:text-slate-700 hover:bg-slate-100"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-6 space-y-4">
          {error && (
            <div className="rounded-lg bg-rose-50 border border-rose-200 text-rose-700 text-xs px-3 py-2">
              {error}
            </div>
          )}

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">Run Name (optional)</label>
            <input
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="e.g., Release Gate: gemini-2.5-flash RC2"
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="grid grid-cols-3 gap-3">
            <div className="col-span-2">
              <label className="block text-xs font-medium text-slate-700 mb-1">Golden Dataset</label>
              <select
                value={datasetId}
                onChange={(e) => setDatasetId(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {datasets.map((ds) => (
                  <option key={ds.id} value={ds.id}>
                    {ds.name} ({ds.caseCount ?? 0} cases)
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Version Snapshot</label>
              <select
                value={datasetVersion}
                onChange={(e) => setDatasetVersion(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
              >
                {(selectedDataset?.versions ?? [{ version: datasetVersion }]).map((v) => (
                  <option key={v.version} value={v.version}>
                    {v.version}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="rounded-xl bg-slate-50 border border-slate-200 p-3 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-slate-500">Baseline Model</div>
              <select
                value={baselineModel}
                onChange={(e) => setBaselineModel(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-xs bg-white font-mono"
              >
                <option value="gemini-2.0-flash">gemini-2.0-flash</option>
                <option value="gemini-1.5-pro">gemini-1.5-pro</option>
                <option value="gemini-2.5-flash">gemini-2.5-flash</option>
              </select>
              <label className="flex items-center justify-between text-xs text-slate-600">
                <span>Temperature</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="2"
                  value={baselineTemp}
                  onChange={(e) => setBaselineTemp(Number(e.target.value))}
                  className="w-16 rounded border border-slate-300 px-2 py-0.5 text-right bg-white font-mono"
                />
              </label>
            </div>

            <div className="rounded-xl bg-indigo-50/50 border border-indigo-200 p-3 space-y-2">
              <div className="text-[11px] font-semibold uppercase tracking-wide text-indigo-700">Candidate Model</div>
              <select
                value={candidateModel}
                onChange={(e) => setCandidateModel(e.target.value)}
                className="w-full rounded-lg border border-indigo-200 px-2.5 py-1.5 text-xs bg-white font-mono"
              >
                <option value="gemini-2.5-flash">gemini-2.5-flash</option>
                <option value="gemini-2.5-pro">gemini-2.5-pro</option>
                <option value="gemini-2.0-flash">gemini-2.0-flash</option>
              </select>
              <label className="flex items-center justify-between text-xs text-indigo-900">
                <span>Temperature</span>
                <input
                  type="number"
                  step="0.1"
                  min="0"
                  max="2"
                  value={candidateTemp}
                  onChange={(e) => setCandidateTemp(Number(e.target.value))}
                  className="w-16 rounded border border-indigo-200 px-2 py-0.5 text-right bg-white font-mono"
                />
              </label>
            </div>
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Gate Environment</label>
              <select
                value={environment}
                onChange={(e) => setEnvironment(e.target.value as EnvironmentName)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
              >
                <option value="staging">staging (relaxed)</option>
                <option value="production">production (strict)</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-medium text-slate-700 mb-1">Commit SHA (optional)</label>
              <input
                type="text"
                value={commitSha}
                onChange={(e) => setCommitSha(e.target.value)}
                placeholder="e.g., 9c4d11a"
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-slate-700 mb-1">
              Candidate System Prompt Override (optional)
            </label>
            <textarea
              rows={2}
              value={promptOverride}
              onChange={(e) => setPromptOverride(e.target.value)}
              placeholder="Leave blank to use each test case's golden system prompt..."
              className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono focus:outline-none focus:ring-2 focus:ring-indigo-500"
            />
          </div>

          <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submitting}
              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm disabled:opacity-50"
            >
              {submitting ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Play className="w-3.5 h-3.5" />}
              Start Evaluation Run
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
