import type { GateStatus, HitlStatus, RunStatus, TestCategory } from '@/lib/types';

export function GateBadge({ status }: { status: GateStatus }) {
  const map: Record<GateStatus, { label: string; cls: string; dot: string }> = {
    pass: {
      label: 'GATE PASS',
      cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-600/20',
      dot: 'bg-emerald-500',
    },
    override_pass: {
      label: 'OVERRIDE PASS',
      cls: 'bg-teal-50 text-teal-700 ring-1 ring-teal-600/20',
      dot: 'bg-teal-500',
    },
    fail: {
      label: 'GATE BLOCKED',
      cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-600/20',
      dot: 'bg-rose-500',
    },
    override_fail: {
      label: 'OVERRIDE BLOCK',
      cls: 'bg-red-50 text-red-700 ring-1 ring-red-600/20',
      dot: 'bg-red-500',
    },
    pending: {
      label: 'EVALUATING',
      cls: 'bg-amber-50 text-amber-700 ring-1 ring-amber-600/20',
      dot: 'bg-amber-500 animate-pulse',
    },
  };
  const cfg = map[status] ?? map.pending;
  return (
    <span className={`inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-[11px] font-semibold tracking-wide ${cfg.cls}`}>
      <span className={`w-1.5 h-1.5 rounded-full ${cfg.dot}`} />
      {cfg.label}
    </span>
  );
}

export function RunStatusBadge({ status }: { status: RunStatus }) {
  const map: Record<RunStatus, { label: string; cls: string }> = {
    queued: { label: 'Queued', cls: 'bg-slate-100 text-slate-600' },
    running: { label: 'Running', cls: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500/20' },
    completed: { label: 'Completed', cls: 'bg-slate-100 text-slate-700' },
    failed: { label: 'Failed', cls: 'bg-rose-50 text-rose-700' },
  };
  const cfg = map[status] ?? map.queued;
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function HitlBadge({ status }: { status: HitlStatus }) {
  const map: Record<HitlStatus, { label: string; cls: string }> = {
    not_required: { label: 'Clean', cls: 'bg-slate-50 text-slate-500 ring-1 ring-slate-200' },
    pending: { label: 'Needs Review', cls: 'bg-amber-50 text-amber-700 ring-1 ring-amber-500/30' },
    approved: { label: 'Approved', cls: 'bg-emerald-50 text-emerald-700 ring-1 ring-emerald-500/20' },
    rejected: { label: 'Rejected', cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-500/20' },
  };
  const cfg = map[status] ?? map.not_required;
  return (
    <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-[11px] font-medium ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function CategoryBadge({ category }: { category: TestCategory }) {
  const map: Record<TestCategory, { label: string; cls: string }> = {
    hallucination: { label: 'Hallucination', cls: 'bg-purple-50 text-purple-700 ring-1 ring-purple-500/20' },
    tone_brand: { label: 'Tone & Brand', cls: 'bg-sky-50 text-sky-700 ring-1 ring-sky-500/20' },
    safety_policy: { label: 'Safety & Policy', cls: 'bg-rose-50 text-rose-700 ring-1 ring-rose-500/20' },
    tool_use: { label: 'Tool Use', cls: 'bg-indigo-50 text-indigo-700 ring-1 ring-indigo-500/20' },
    edge_case: { label: 'Edge Case', cls: 'bg-amber-50 text-amber-700 ring-1 ring-amber-500/20' },
  };
  const cfg = map[category] ?? map.tool_use;
  return (
    <span className={`inline-flex items-center rounded-md px-2 py-0.5 text-[11px] font-medium ${cfg.cls}`}>
      {cfg.label}
    </span>
  );
}

export function ScoreDelta({ base, cand, suffix = '', invert = false }: { base: number; cand: number; suffix?: string; invert?: boolean }) {
  const diff = Number((cand - base).toFixed(1));
  const improved = invert ? diff < 0 : diff > 0;
  const regressed = invert ? diff > 0 : diff < 0;
  const cls = improved
    ? 'text-emerald-600'
    : regressed
    ? 'text-rose-600 font-semibold'
    : 'text-slate-400';
  const sign = diff > 0 ? '+' : '';
  return (
    <span className={`text-xs tabular-nums ${cls}`}>
      {diff === 0 ? '±0' : `${sign}${diff}`}{suffix}
    </span>
  );
}
