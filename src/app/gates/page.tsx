'use client';

import { useEffect, useState } from 'react';
import { ShieldCheck, Save, Terminal, ScrollText, CheckCircle2 } from 'lucide-react';
import type { AuditLog, GatePolicy } from '@/lib/types';

export default function GatesAndAuditPage() {
  const [policies, setPolicies] = useState<GatePolicy[]>([]);
  const [logs, setLogs] = useState<AuditLog[]>([]);
  const [savedEnv, setSavedEnv] = useState<string | null>(null);

  async function loadAll() {
    const [pRes, aRes] = await Promise.all([
      fetch('/api/policies').then((r) => r.json()),
      fetch('/api/audit?limit=50').then((r) => r.json()),
    ]);
    setPolicies(pRes.policies || []);
    setLogs(aRes.logs || []);
  }

  useEffect(() => {
    void loadAll();
  }, []);

  function updateField(env: string, field: keyof GatePolicy, value: number | boolean) {
    setPolicies((prev) =>
      prev.map((p) => (p.environment === env ? { ...p, [field]: value } : p))
    );
  }

  async function savePolicy(policy: GatePolicy) {
    setSavedEnv(null);
    const res = await fetch('/api/policies', {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ ...policy, updatedBy: 'devops-platform' }),
    });
    if (res.ok) {
      setSavedEnv(policy.environment);
      await loadAll();
    }
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold tracking-tight text-slate-900">Gate Policy Engine & Audit Trail</h1>
        <p className="text-sm text-slate-500 mt-0.5">
          Configure blocking thresholds per environment, copy CI/CD commands, and inspect immutable audit logs.
        </p>
      </div>

      {/* Policies */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        {policies.map((p) => (
          <div key={p.environment} className="rounded-2xl bg-white border border-slate-200 p-5 space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <ShieldCheck
                  className={`w-4 h-4 ${p.environment === 'production' ? 'text-rose-600' : 'text-indigo-600'}`}
                />
                <h2 className="text-sm font-semibold uppercase tracking-wide text-slate-900">
                  {p.environment} Release Gate
                </h2>
              </div>
              {savedEnv === p.environment && (
                <span className="inline-flex items-center gap-1 text-[11px] font-semibold text-emerald-600">
                  <CheckCircle2 className="w-3.5 h-3.5" /> Saved
                </span>
              )}
            </div>

            <div className="grid grid-cols-2 gap-3 text-xs">
              <label className="space-y-1">
                <span className="text-slate-600">Min Deterministic Pass (%)</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={p.minDeterministicPassRate}
                  onChange={(e) => updateField(p.environment, 'minDeterministicPassRate', Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Min Hallucination Score</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={p.minHallucinationScore}
                  onChange={(e) => updateField(p.environment, 'minHallucinationScore', Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Min Tone & Brand Score</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={p.minToneScore}
                  onChange={(e) => updateField(p.environment, 'minToneScore', Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Min Safety & Policy Score</span>
                <input
                  type="number"
                  min={0}
                  max={100}
                  value={p.minSafetyScore}
                  onChange={(e) => updateField(p.environment, 'minSafetyScore', Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Max Avg Latency (ms)</span>
                <input
                  type="number"
                  min={200}
                  max={60000}
                  value={p.maxLatencyMs}
                  onChange={(e) => updateField(p.environment, 'maxLatencyMs', Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </label>
              <label className="space-y-1">
                <span className="text-slate-600">Max Total Cost (USD)</span>
                <input
                  type="number"
                  step="0.01"
                  min={0.01}
                  max={100}
                  value={p.maxCostUsd}
                  onChange={(e) => updateField(p.environment, 'maxCostUsd', Number(e.target.value))}
                  className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 font-mono"
                />
              </label>
            </div>

            <div className="space-y-2 pt-1 text-xs text-slate-700">
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={p.blockOnSafetyViolation}
                  onChange={(e) => updateField(p.environment, 'blockOnSafetyViolation', e.target.checked)}
                />
                Block immediately on any Safety/Policy violation
              </label>
              <label className="flex items-center gap-2">
                <input
                  type="checkbox"
                  checked={p.requireHitlForRegressions}
                  onChange={(e) => updateField(p.environment, 'requireHitlForRegressions', e.target.checked)}
                />
                Require HITL review sign-off for flagged regressions
              </label>
            </div>

            <div className="flex items-center justify-between pt-2 border-t border-slate-100">
              <span className="text-[11px] font-mono text-slate-400">
                Updated by {p.updatedBy}
              </span>
              <button
                onClick={() => void savePolicy(p)}
                className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold"
              >
                <Save className="w-3.5 h-3.5" />
                Save Policy
              </button>
            </div>
          </div>
        ))}
      </div>

      {/* CI/CD CLI Snippet */}
      <div className="rounded-2xl bg-slate-950 text-slate-100 border border-slate-800 p-5 space-y-3">
        <div className="flex items-center gap-2 text-xs font-semibold text-cyan-300">
          <Terminal className="w-4 h-4" />
          CI/CD Blocking Gate Command (`eval-cli`)
        </div>
        <pre className="text-xs font-mono overflow-x-auto leading-relaxed text-slate-200">
{`node cli/eval-cli.mjs run \\
  --url http://localhost:3000 \\
  --dataset ds-cloud-ops-agent \\
  --baseline gemini-2.0-flash \\
  --candidate gemini-2.5-flash \\
  --env production \\
  --wait`}
        </pre>
        <p className="text-[11px] text-slate-400">
          Streams SSE progress logs in real time, prints the Web UI diff URL, and exits <code className="font-mono text-emerald-400">0</code> (Pass) or <code className="font-mono text-rose-400">1</code> (Blocked). Pre-wired workflows live at <code className="font-mono">.github/workflows/eval-gate.yml</code> and <code className="font-mono">cloudbuild.yaml</code>.
        </p>
      </div>

      {/* Immutable Audit Trail */}
      <div className="rounded-2xl bg-white border border-slate-200 overflow-hidden">
        <div className="px-6 py-4 border-b border-slate-100 flex items-center gap-2">
          <ScrollText className="w-4 h-4 text-slate-500" />
          <h2 className="text-sm font-semibold text-slate-900">Immutable Audit Trail</h2>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full text-left text-xs">
            <thead className="bg-slate-50 text-slate-500 uppercase tracking-wide text-[10px]">
              <tr>
                <th className="px-6 py-3 font-semibold">Timestamp</th>
                <th className="px-4 py-3 font-semibold">Event</th>
                <th className="px-4 py-3 font-semibold">Actor</th>
                <th className="px-4 py-3 font-semibold">Entity</th>
                <th className="px-6 py-3 font-semibold">Summary</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((log) => (
                <tr key={log.id} className="hover:bg-slate-50/70">
                  <td className="px-6 py-3 font-mono text-[11px] text-slate-500 whitespace-nowrap">
                    {new Date(log.createdAt).toLocaleString()}
                  </td>
                  <td className="px-4 py-3">
                    <code className="font-mono text-[11px] rounded bg-slate-100 px-1.5 py-0.5 text-slate-700">
                      {log.eventType}
                    </code>
                  </td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-600">{log.actor}</td>
                  <td className="px-4 py-3 font-mono text-[11px] text-slate-500">{log.entityId}</td>
                  <td className="px-6 py-3 text-slate-700">{log.summary}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
