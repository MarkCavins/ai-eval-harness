'use client';

import Link from 'next/link';
import { useEffect, useState } from 'react';
import { UserCheck, ArrowRight, CheckCircle2, XCircle } from 'lucide-react';
import type { EvalResult, EnvironmentName } from '@/lib/types';
import { CategoryBadge, HitlBadge } from '@/components/StatusBadge';

type FlaggedItem = EvalResult & {
  runName: string;
  environment: EnvironmentName;
  candidateModel: string;
};

export default function ReviewsPage() {
  const [items, setItems] = useState<FlaggedItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [reviewer, setReviewer] = useState('pm-reviewer');
  const [commentById, setCommentById] = useState<Record<string, string>>({});
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  async function loadQueue() {
    setLoading(true);
    try {
      const res = await fetch('/api/reviews');
      const data = await res.json();
      setItems(data.flaggedItems || []);
    } finally {
      setLoading(false);
    }
  }

  useEffect(() => {
    void loadQueue();
  }, []);

  async function submitDecision(item: FlaggedItem, decision: 'approved' | 'rejected') {
    const comment = (commentById[item.id] || '').trim() || `Reviewed regression in ${item.testCaseTitle}.`;
    const res = await fetch('/api/reviews', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        runId: item.runId,
        resultId: item.id,
        reviewer: reviewer.trim() || 'pm-reviewer',
        decision,
        comment,
      }),
    });
    if (res.ok) {
      setStatusMsg(`Marked "${item.testCaseTitle}" as ${decision.toUpperCase()} and updated release gate status.`);
      await loadQueue();
    }
  }

  const pendingCount = items.filter((i) => i.hitlStatus === 'pending').length;

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">HITL Review Queue</h1>
          <p className="text-sm text-slate-500 mt-0.5">
            {pendingCount} flagged regression(s) awaiting human sign-off before deployment gate release.
          </p>
        </div>
        <div className="flex items-center gap-2 text-xs">
          <span className="text-slate-500">Reviewer handle:</span>
          <input
            value={reviewer}
            onChange={(e) => setReviewer(e.target.value)}
            className="rounded-lg border border-slate-300 bg-white px-2.5 py-1.5 font-mono text-xs"
          />
        </div>
      </div>

      {statusMsg && (
        <div className="rounded-xl bg-emerald-50 border border-emerald-200 px-4 py-3 text-xs text-emerald-800">
          {statusMsg}
        </div>
      )}

      {loading ? (
        <div className="rounded-xl bg-white border border-slate-200 p-8 text-center text-sm text-slate-400">
          Loading flagged regressions...
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-xl bg-white border border-slate-200 p-10 text-center space-y-2">
          <UserCheck className="w-8 h-8 text-emerald-500 mx-auto" />
          <div className="text-sm font-semibold text-slate-900">Review queue is clear</div>
          <p className="text-xs text-slate-500">No flagged regressions across recent evaluation runs.</p>
        </div>
      ) : (
        <div className="space-y-4">
          {items.map((item) => (
            <div key={item.id} className="rounded-2xl bg-white border border-slate-200 p-5 space-y-3">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-sm font-semibold text-slate-900">{item.testCaseTitle}</h2>
                    <CategoryBadge category={item.category} />
                    <HitlBadge status={item.hitlStatus} />
                  </div>
                  <p className="text-[11px] font-mono text-slate-500 mt-1">
                    {item.runName} · {item.environment} · candidate {item.candidateModel}
                  </p>
                </div>
                <Link
                  href={`/runs/${item.runId}`}
                  className="inline-flex items-center gap-1 text-xs font-semibold text-indigo-600 hover:text-indigo-800"
                >
                  Open Side-by-Side Diff <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>

              <div className="rounded-lg bg-rose-50/70 border border-rose-100 p-3 text-xs text-rose-900">
                <ul className="list-disc list-inside space-y-0.5">
                  {item.regressionReasons.map((r, i) => (
                    <li key={i}>{r}</li>
                  ))}
                </ul>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-[11px]">
                <div className="rounded-lg bg-slate-50 border border-slate-200 p-3">
                  <div className="font-semibold text-slate-500 uppercase tracking-wide text-[10px]">
                    Baseline Final Output ({item.baselineJudge.overallScore})
                  </div>
                  <p className="mt-1 text-slate-700 leading-relaxed">{item.baselineTrace.finalOutput}</p>
                </div>
                <div className="rounded-lg bg-indigo-50/40 border border-indigo-200 p-3">
                  <div className="font-semibold text-indigo-600 uppercase tracking-wide text-[10px]">
                    Candidate Final Output ({item.candidateJudge.overallScore})
                  </div>
                  <p className="mt-1 text-slate-800 leading-relaxed">{item.candidateTrace.finalOutput}</p>
                </div>
              </div>

              {item.hitlStatus === 'pending' && (
                <div className="flex flex-wrap items-center gap-2 pt-2 border-t border-slate-100">
                  <input
                    value={commentById[item.id] || ''}
                    onChange={(e) => setCommentById((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    placeholder="Add audit note (optional)..."
                    className="flex-1 min-w-[220px] rounded-lg border border-slate-300 px-3 py-1.5 text-xs"
                  />
                  <button
                    onClick={() => void submitDecision(item, 'approved')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-700 text-white text-xs font-semibold"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" /> Approve
                  </button>
                  <button
                    onClick={() => void submitDecision(item, 'rejected')}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-rose-600 hover:bg-rose-700 text-white text-xs font-semibold"
                  >
                    <XCircle className="w-3.5 h-3.5" /> Reject
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
