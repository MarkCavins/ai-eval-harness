'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useEffect, useState } from 'react';
import {
  LayoutDashboard,
  Database,
  PlayCircle,
  UserCheck,
  ShieldCheck,
  Terminal,
  Sparkles,
} from 'lucide-react';

const NAV_ITEMS = [
  { href: '/', label: 'Eval Dashboard', icon: LayoutDashboard },
  { href: '/datasets', label: 'Dataset Studio', icon: Database },
  { href: '/runs', label: 'A/B Eval Runs', icon: PlayCircle },
  { href: '/reviews', label: 'HITL Review Queue', icon: UserCheck },
  { href: '/gates', label: 'Gates & Audit Log', icon: ShieldCheck },
];

export function Sidebar() {
  const pathname = usePathname();
  const [mode, setMode] = useState<'live' | 'mock'>('mock');

  useEffect(() => {
    fetch('/api/health')
      .then((r) => r.json())
      .then((d) => setMode(d.executionMode === 'live' ? 'live' : 'mock'))
      .catch(() => setMode('mock'));
  }, []);

  return (
    <aside className="w-[248px] shrink-0 bg-slate-950 text-slate-200 flex flex-col border-r border-slate-800/80 min-h-screen sticky top-0 h-screen">
      <div className="px-5 py-5 border-b border-slate-800/80">
        <Link href="/" className="flex items-center gap-2.5">
          <div className="w-8 h-8 rounded-lg bg-gradient-to-br from-indigo-500 to-cyan-500 flex items-center justify-center shadow-sm">
            <Sparkles className="w-4 h-4 text-white" />
          </div>
          <div>
            <div className="text-sm font-semibold tracking-tight text-white">AgentGate</div>
            <div className="text-[11px] text-slate-400">Gemini Eval Harness</div>
          </div>
        </Link>
      </div>

      <nav className="flex-1 px-3 py-4 space-y-1">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const active =
            item.href === '/' ? pathname === '/' : pathname.startsWith(item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              className={`flex items-center gap-2.5 px-3 py-2 rounded-lg text-[13px] font-medium transition-colors ${
                active
                  ? 'bg-indigo-600/20 text-indigo-300 ring-1 ring-indigo-500/30'
                  : 'text-slate-400 hover:text-slate-100 hover:bg-slate-900'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{item.label}</span>
            </Link>
          );
        })}
      </nav>

      <div className="px-4 py-4 border-t border-slate-800/80 space-y-3">
        <div className="rounded-lg bg-slate-900/90 border border-slate-800 p-3">
          <div className="flex items-center justify-between mb-1">
            <span className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
              Runtime Mode
            </span>
            <span
              className={`inline-flex items-center gap-1 text-[10px] font-semibold px-1.5 py-0.5 rounded ${
                mode === 'live'
                  ? 'bg-emerald-500/15 text-emerald-300'
                  : 'bg-amber-500/15 text-amber-300'
              }`}
            >
              <span
                className={`w-1.5 h-1.5 rounded-full ${
                  mode === 'live' ? 'bg-emerald-400' : 'bg-amber-400'
                }`}
              />
              {mode === 'live' ? 'LIVE GEMINI' : 'MOCK SIM'}
            </span>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed">
            {mode === 'live'
              ? 'Connected via @google/genai SDK.'
              : 'Set GEMINI_API_KEY to switch from deterministic simulator to live Gemini API.'}
          </p>
        </div>

        <div className="flex items-center gap-2 text-[11px] text-slate-500 px-1">
          <Terminal className="w-3.5 h-3.5" />
          <code className="font-mono text-slate-400">eval-cli run --wait</code>
        </div>
      </div>
    </aside>
  );
}
