import React, { useState } from 'react';
import { CheckCircle2, ChevronDown, ChevronRight, Loader2, ShieldAlert } from 'lucide-react';
import { ToolTrace } from '../types';

export const ToolTracePanel: React.FC<{ traces: ToolTrace[]; defaultOpen?: boolean }> = ({
  traces,
  defaultOpen = false,
}) => {
  const [open, setOpen] = useState(defaultOpen || traces.some((t) => t.status === 'running'));
  if (traces.length === 0) return null;

  const hasError = traces.some((t) => t.status === 'error');
  const isRunning = traces.some((t) => t.status === 'running');

  return (
    <div className="mb-2.5 overflow-hidden rounded-xl border border-ink/10 bg-canvas/70">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center justify-between px-3 py-2 text-left text-xs font-medium text-ink-muted hover:bg-ink/[0.03]"
        aria-expanded={open}
      >
        <span className="flex items-center gap-2">
          {isRunning ? (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-brand" />
          ) : hasError ? (
            <ShieldAlert className="h-3.5 w-3.5 text-rose-600" />
          ) : (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600" />
          )}
          <span>
            {isRunning
              ? 'Running MCP tools…'
              : `${traces.length} verified MCP tool step${traces.length > 1 ? 's' : ''}`}
          </span>
        </span>
        {open ? <ChevronDown className="h-3.5 w-3.5" /> : <ChevronRight className="h-3.5 w-3.5" />}
      </button>

      {open && (
        <ul className="space-y-1 border-t border-ink/10 px-3 py-2 text-[11px]">
          {traces.map((t) => (
            <li key={t.id} className="flex items-start justify-between gap-2">
              <div className="flex items-start gap-2">
                {t.status === 'running' ? (
                  <Loader2 className="mt-0.5 h-3 w-3 shrink-0 animate-spin text-brand" />
                ) : t.status === 'error' ? (
                  <ShieldAlert className="mt-0.5 h-3 w-3 shrink-0 text-rose-600" />
                ) : (
                  <CheckCircle2 className="mt-0.5 h-3 w-3 shrink-0 text-emerald-600" />
                )}
                <div>
                  <span className="font-medium text-ink">{t.label}</span>
                  <span className="ml-1.5 rounded bg-ink/5 px-1 py-0.5 font-mono text-[10px] text-ink-muted">
                    {t.toolName}
                  </span>
                  {t.summary && <p className="mt-0.5 text-rose-600">{t.summary}</p>}
                </div>
              </div>
              {typeof t.durationMs === 'number' && (
                <span className="shrink-0 font-mono text-[10px] text-ink-subtle">{t.durationMs}ms</span>
              )}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
};
