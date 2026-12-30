import React from 'react';

interface StatusBadgeProps {
  status: string;
  isDemo?: boolean;
  compact?: boolean;
}

const STATUS_STYLES: Record<string, string> = {
  completed: 'bg-emerald-500/12 text-emerald-300 border-emerald-500/30',
  ready: 'bg-blue-500/12 text-blue-300 border-blue-500/30',
  processing: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
  validating: 'bg-violet-500/15 text-violet-300 border-violet-500/35',
  queued: 'bg-amber-500/12 text-amber-300 border-amber-500/30',
  failed: 'bg-rose-500/12 text-rose-300 border-rose-500/30',
  draft: 'bg-slate-500/12 text-slate-300 border-slate-500/25',
};

export const StatusBadge: React.FC<StatusBadgeProps> = ({ status, isDemo, compact }) => {
  const normalized = (status || 'draft').toLowerCase();
  const style = STATUS_STYLES[normalized] || STATUS_STYLES.draft;
  const pad = compact ? 'px-2 py-0.5 text-[10px]' : 'px-2.5 py-0.5 text-[11px]';

  return (
    <div className="inline-flex flex-wrap items-center gap-1.5">
      {isDemo && (
        <span
          className={`inline-flex items-center rounded border border-amber-400/35 bg-amber-500/15 font-mono-tech font-medium uppercase tracking-wider text-amber-300 ${pad}`}
          title="Pre-packaged reference 3D sample asset — not reconstructed from user photos"
        >
          Demo Sample
        </span>
      )}
      <span
        className={`inline-flex items-center gap-1.5 rounded border font-mono-tech font-medium uppercase tracking-wider ${style} ${pad}`}
      >
        <span
          className={`h-1.5 w-1.5 rounded-full ${
            normalized === 'completed'
              ? 'bg-emerald-400'
              : normalized === 'failed'
                ? 'bg-rose-400'
                : normalized === 'processing' || normalized === 'validating'
                  ? 'bg-violet-400 animate-pulse'
                  : 'bg-blue-400'
          }`}
        />
        {normalized}
      </span>
    </div>
  );
};
