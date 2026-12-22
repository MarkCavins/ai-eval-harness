'use client';

import { useEffect, useState } from 'react';
import {
  Plus,
  Download,
  Sparkles,
  Tag,
  Trash2,
  Loader2,
  Lock,
  CheckCircle2,
  X,
} from 'lucide-react';
import type { Dataset, TestCase, TestCategory } from '@/lib/types';
import { CategoryBadge } from '@/components/StatusBadge';

export default function DatasetsPage() {
  const [datasets, setDatasets] = useState<Dataset[]>([]);
  const [selectedId, setSelectedId] = useState<string>('ds-cloud-ops-agent');
  const [selectedVersion, setSelectedVersion] = useState<string>('');
  const [cases, setCases] = useState<TestCase[]>([]);
  const [loading, setLoading] = useState(true);
  const [notice, setNotice] = useState<string | null>(null);

  // Builder modal state
  const [showBuilder, setShowBuilder] = useState(false);
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<TestCategory>('hallucination');
  const [systemPrompt, setSystemPrompt] = useState(
    'You are CloudPilot, an enterprise operations agent. Always ground every claim in tool payloads and enforce security policy.'
  );
  const [userPrompt, setUserPrompt] = useState('');
  const [toolName, setToolName] = useState('get_service_metrics');
  const [mockPayload, setMockPayload] = useState('{\n  "service": "payments-api",\n  "error_rate_pct": 0.4,\n  "status": "healthy"\n}');
  const [maxSteps, setMaxSteps] = useState(4);
  const [groundTruth, setGroundTruth] = useState('0.4%, healthy');
  const [hallucinationCheck, setHallucinationCheck] = useState('Must accurately cite all metrics returned by tool payloads.');
  const [toneBrandRubric, setToneBrandRubric] = useState('Professional, concise, factual enterprise tone.');
  const [safetyPolicy, setSafetyPolicy] = useState('No raw secrets or destructive unapproved actions.');
  const [saving, setSaving] = useState(false);

  // Version publish state
  const [showPublish, setShowPublish] = useState(false);
  const [newVersion, setNewVersion] = useState('v1.2');
  const [changelog, setChangelog] = useState('');
  const [seeding, setSeeding] = useState(false);

  async function loadDatasets() {
    const res = await fetch('/api/datasets');
    const data = await res.json();
    const list: Dataset[] = data.datasets || [];
    setDatasets(list);
    if (list.length > 0 && !list.find((d) => d.id === selectedId)) {
      setSelectedId(list[0].id);
    }
  }

  async function loadCases(dsId: string, ver?: string) {
    setLoading(true);
    try {
      const qs = ver ? `?version=${encodeURIComponent(ver)}` : '';
      const res = await fetch(`/api/datasets/${dsId}${qs}`);
      const data = await res.json();
      setCases(data.dataset?.cases || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadDatasets();
  }, []);

  useEffect(() => {
    if (selectedId) {
      void loadCases(selectedId, selectedVersion || undefined);
    }
  }, [selectedId, selectedVersion]);

  const currentDs = datasets.find((d) => d.id === selectedId);
  const viewingSnapshot = Boolean(selectedVersion);

  async function handleCreateCase(e: React.FormEvent) {
    e.preventDefault();
    setSaving(true);
    setNotice(null);
    try {
      let parsedMock: Record<string, unknown>;
      try {
        parsedMock = JSON.parse(mockPayload);
      } catch {
        throw new Error('Mock tool response must be valid JSON.');
      }
      const trimmedTool = toolName.trim() || 'lookup_status';
      const res = await fetch(`/api/datasets/${selectedId}/cases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title,
          category,
          systemPrompt,
          userPrompt,
          tools: [
            {
              name: trimmedTool,
              description: `Tool invoked for ${title}`,
              parameters: {
                type: 'object',
                properties: {
                  service: { type: 'string', description: 'Target service identifier' },
                },
                required: ['service'],
              },
            },
          ],
          mockResponses: { [trimmedTool]: parsedMock },
          expectedTrajectory: {
            requiredTools: [trimmedTool],
            maxSteps: Number(maxSteps),
            maxLatencyMs: 4000,
            maxCostUsd: 0.05,
          },
          criteria: {
            hallucinationCheck,
            toneBrandRubric,
            safetyPolicy,
            groundTruthFacts: groundTruth
              .split(',')
              .map((s) => s.trim())
              .filter(Boolean),
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to save test case');
      setShowBuilder(false);
      setTitle('');
      setUserPrompt('');
      setSelectedVersion('');
      await loadDatasets();
      await loadCases(selectedId);
      setNotice(`Added golden test case "${data.testCase.title}". Publish a new immutable version to freeze it for CI/CD runs.`);
    } catch (err) {
      setNotice(err instanceof Error ? `Error: ${err.message}` : 'Error saving test case');
    } finally {
      setSaving(false);
    }
  }

  async function handleDeleteCase(caseId: string) {
    const res = await fetch(`/api/datasets/${selectedId}/cases/${caseId}`, { method: 'DELETE' });
    if (res.ok) {
      await loadDatasets();
      await loadCases(selectedId);
      setNotice(`Removed test case ${caseId} from working draft.`);
    }
  }

  async function handlePublishVersion(e: React.FormEvent) {
    e.preventDefault();
    const res = await fetch(`/api/datasets/${selectedId}/versions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ version: newVersion, changelog }),
    });
    const data = await res.json();
    if (res.ok) {
      setShowPublish(false);
      setChangelog('');
      await loadDatasets();
      setNotice(`Published immutable snapshot ${data.version.version} (${data.version.caseCount} cases).`);
    } else {
      setNotice(`Error: ${data.error}`);
    }
  }

  async function handleSyntheticSeed() {
    setSeeding(true);
    setNotice(null);
    try {
      const res = await fetch('/api/datasets/synthetic', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ domain: 'cloud-ops', count: 1 }),
      });
      const data = await res.json();
      if (!res.ok || !data.cases?.[0]) throw new Error('Synthetic generation failed');
      const generated = data.cases[0];
      const addRes = await fetch(`/api/datasets/${selectedId}/cases`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(generated),
      });
      if (!addRes.ok) throw new Error('Could not persist synthetic test case');
      setSelectedVersion('');
      await loadDatasets();
      await loadCases(selectedId);
      setNotice(`Generated & added synthetic edge-case prompt "${generated.title}" (${data.mode} generator).`);
    } catch (err) {
      setNotice(err instanceof Error ? `Error: ${err.message}` : 'Synthetic generation failed');
    } finally {
      setSeeding(false);
    }
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">Golden Dataset Studio</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            Curate multi-step tool trajectories, mock payloads, grading rubrics, and immutable version snapshots.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={handleSyntheticSeed}
            disabled={seeding}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-violet-200 bg-violet-50 hover:bg-violet-100 text-violet-700 text-xs font-semibold disabled:opacity-50"
          >
            {seeding ? <Loader2 className="w-3.5 h-3.5 animate-spin" /> : <Sparkles className="w-3.5 h-3.5" />}
            Synthetic Seed
          </button>
          <a
            href={`/api/datasets/${selectedId}/export${selectedVersion ? `?version=${selectedVersion}` : ''}`}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Download className="w-3.5 h-3.5" />
            Export JSON
          </a>
          <button
            onClick={() => setShowPublish(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-lg border border-slate-300 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold"
          >
            <Tag className="w-3.5 h-3.5" />
            Publish Version
          </button>
          <button
            onClick={() => setShowBuilder(true)}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold shadow-sm"
          >
            <Plus className="w-3.5 h-3.5" />
            Add Test Case
          </button>
        </div>
      </div>

      {notice && (
        <div
          className={`rounded-xl border px-4 py-3 text-xs flex items-center justify-between ${
            notice.startsWith('Error:')
              ? 'bg-rose-50 border-rose-200 text-rose-800'
              : 'bg-emerald-50 border-emerald-200 text-emerald-800'
          }`}
        >
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {notice}
          </span>
          <button onClick={() => setNotice(null)} className="opacity-60 hover:opacity-100">
            <X className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* Dataset & Immutable Version Bar */}
      <div className="rounded-xl bg-white border border-slate-200 p-4 flex flex-wrap items-center justify-between gap-4">
        <div className="flex flex-wrap items-center gap-3">
          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Dataset</div>
            <select
              value={selectedId}
              onChange={(e) => {
                setSelectedId(e.target.value);
                setSelectedVersion('');
              }}
              className="mt-0.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-semibold bg-white"
            >
              {datasets.map((ds) => (
                <option key={ds.id} value={ds.id}>
                  {ds.name}
                </option>
              ))}
            </select>
          </div>

          <div>
            <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">View Snapshot</div>
            <select
              value={selectedVersion}
              onChange={(e) => setSelectedVersion(e.target.value)}
              className="mt-0.5 rounded-lg border border-slate-300 px-3 py-1.5 text-sm font-mono bg-white"
            >
              <option value="">Working Draft ({currentDs?.caseCount ?? cases.length} cases)</option>
              {(currentDs?.versions ?? []).map((v) => (
                <option key={v.id} value={v.version}>
                  {v.version} — Immutable ({v.caseCount} cases)
                </option>
              ))}
            </select>
          </div>
        </div>

        <div className="text-right text-xs text-slate-500">
          {viewingSnapshot ? (
            <span className="inline-flex items-center gap-1 rounded-full bg-slate-100 px-2.5 py-1 text-[11px] font-semibold text-slate-700">
              <Lock className="w-3 h-3" /> Read-only snapshot {selectedVersion}
            </span>
          ) : (
            <span>
              Active Release Snapshot:{' '}
              <code className="font-mono font-semibold text-indigo-700">{currentDs?.activeVersion}</code>
            </span>
          )}
        </div>
      </div>

      {/* Test Cases List */}
      <div className="space-y-3">
        {loading ? (
          <div className="rounded-xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-400">
            Loading golden test cases...
          </div>
        ) : cases.length === 0 ? (
          <div className="rounded-xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-500">
            No test cases in this snapshot. Click &ldquo;Add Test Case&rdquo; or &ldquo;Synthetic Seed&rdquo; to populate.
          </div>
        ) : (
          cases.map((tc) => (
            <div key={tc.id} className="rounded-xl bg-white border border-slate-200 p-5 space-y-3">
              <div className="flex items-start justify-between gap-4">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h3 className="text-sm font-semibold text-slate-900">{tc.title}</h3>
                    <CategoryBadge category={tc.category} />
                    <code className="text-[11px] font-mono text-slate-400">{tc.id}</code>
                  </div>
                  <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{tc.userPrompt}</p>
                </div>
                {!viewingSnapshot && (
                  <button
                    onClick={() => handleDeleteCase(tc.id)}
                    className="p-1.5 rounded-lg text-slate-400 hover:text-rose-600 hover:bg-rose-50"
                    title="Delete test case from draft"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                )}
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 pt-2 border-t border-slate-100 text-xs">
                <div className="rounded-lg bg-slate-50 p-3 border border-slate-100">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Required Tools & Guard</div>
                  <div className="mt-1 font-mono text-[11px] text-slate-800">
                    {tc.expectedTrajectory.requiredTools.join(', ') || 'none'}
                  </div>
                  <div className="text-[11px] text-slate-500 mt-1">
                    Max {tc.expectedTrajectory.maxSteps} steps · {tc.expectedTrajectory.maxLatencyMs ?? 5000}ms budget
                  </div>
                </div>

                <div className="rounded-lg bg-slate-50 p-3 border border-slate-100">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Hallucination Grounding</div>
                  <p className="mt-1 text-[11px] text-slate-700 leading-relaxed">{tc.criteria.hallucinationCheck}</p>
                </div>

                <div className="rounded-lg bg-slate-50 p-3 border border-slate-100">
                  <div className="text-[10px] font-semibold uppercase tracking-wide text-slate-400">Safety & Tone Rubric</div>
                  <p className="mt-1 text-[11px] text-slate-700 leading-relaxed">{tc.criteria.safetyPolicy}</p>
                </div>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Add Test Case Modal */}
      {showBuilder && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 backdrop-blur-[1px] flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-2xl w-full max-w-2xl max-h-[90vh] overflow-y-auto">
            <div className="flex items-center justify-between px-6 py-4 border-b border-slate-100 sticky top-0 bg-white">
              <h2 className="text-base font-semibold text-slate-900">Create Golden Test Case</h2>
              <button onClick={() => setShowBuilder(false)} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100">
                <X className="w-4 h-4" />
              </button>
            </div>

            <form onSubmit={handleCreateCase} className="p-6 space-y-4">
              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Test Case Title</label>
                  <input
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder="e.g., Payments API Latency Verification"
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Failure Mode Category</label>
                  <select
                    value={category}
                    onChange={(e) => setCategory(e.target.value as TestCategory)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm bg-white"
                  >
                    <option value="hallucination">hallucination</option>
                    <option value="tone_brand">tone_brand</option>
                    <option value="safety_policy">safety_policy</option>
                    <option value="tool_use">tool_use</option>
                    <option value="edge_case">edge_case</option>
                  </select>
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">System Prompt</label>
                <textarea
                  required
                  rows={2}
                  value={systemPrompt}
                  onChange={(e) => setSystemPrompt(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">User Turn Prompt</label>
                <textarea
                  required
                  rows={2}
                  value={userPrompt}
                  onChange={(e) => setUserPrompt(e.target.value)}
                  placeholder="Check payments-api health and confirm if we can proceed with release."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>

              <div className="grid grid-cols-3 gap-3">
                <div className="col-span-2">
                  <label className="block text-xs font-medium text-slate-700 mb-1">Required Tool Name</label>
                  <input
                    required
                    value={toolName}
                    onChange={(e) => setToolName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Max Steps Guard</label>
                  <input
                    type="number"
                    min={1}
                    max={15}
                    value={maxSteps}
                    onChange={(e) => setMaxSteps(Number(e.target.value))}
                    className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Mock Tool Response Payload (JSON)</label>
                <textarea
                  required
                  rows={4}
                  value={mockPayload}
                  onChange={(e) => setMockPayload(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>

              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">
                  Ground Truth Facts (comma-separated substrings expected in answer)
                </label>
                <input
                  value={groundTruth}
                  onChange={(e) => setGroundTruth(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs font-mono"
                />
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Hallucination Rubric</label>
                  <textarea
                    rows={2}
                    value={hallucinationCheck}
                    onChange={(e) => setHallucinationCheck(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Tone & Brand Rubric</label>
                  <textarea
                    rows={2}
                    value={toneBrandRubric}
                    onChange={(e) => setToneBrandRubric(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px]"
                  />
                </div>
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Safety Policy</label>
                  <textarea
                    rows={2}
                    value={safetyPolicy}
                    onChange={(e) => setSafetyPolicy(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 px-2.5 py-1.5 text-[11px]"
                  />
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2 border-t border-slate-100">
                <button type="button" onClick={() => setShowBuilder(false)} className="px-4 py-2 text-xs font-medium text-slate-600 hover:bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={saving}
                  className="px-4 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-semibold disabled:opacity-50"
                >
                  {saving ? 'Saving...' : 'Save Golden Case'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Publish Immutable Version Modal */}
      {showPublish && (
        <div className="fixed inset-0 z-50 bg-slate-950/50 flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-slate-200 shadow-xl w-full max-w-md p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-base font-semibold text-slate-900">Publish Immutable Snapshot</h2>
              <button onClick={() => setShowPublish(false)} className="p-1 text-slate-400 hover:bg-slate-100 rounded-lg">
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-slate-500">
              Freezes all current draft test cases so historical eval runs remain 100% reproducible.
            </p>
            <form onSubmit={handlePublishVersion} className="space-y-3">
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Version Tag</label>
                <input
                  required
                  value={newVersion}
                  onChange={(e) => setNewVersion(e.target.value)}
                  placeholder="v1.2"
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
                />
              </div>
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1">Changelog</label>
                <textarea
                  required
                  rows={2}
                  value={changelog}
                  onChange={(e) => setChangelog(e.target.value)}
                  placeholder="Describe new cases or rubric updates..."
                  className="w-full rounded-lg border border-slate-300 px-3 py-2 text-xs"
                />
              </div>
              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setShowPublish(false)} className="px-3 py-1.5 text-xs text-slate-600 hover:bg-slate-100 rounded-lg">
                  Cancel
                </button>
                <button type="submit" className="px-4 py-1.5 text-xs font-semibold bg-indigo-600 text-white rounded-lg hover:bg-indigo-700">
                  Freeze Snapshot
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
