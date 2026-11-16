'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { adminRequest } from './api';
import { buttonGhostClass } from './ui';

interface ProviderReport {
  name: string;
  listed: number;
  serving: number;
  reachable: boolean;
  reason?: string;
}

interface SyncResult {
  added: number;
  updated: number;
  disabled: number;
  perProvider: ProviderReport[];
}

/**
 * Pulls the live model list from every enabled provider and rebuilds the
 * catalogue. The result is reported as counts so the operator knows what
 * changed.
 *
 * The per-provider breakdown matters more than the totals. A provider that
 * lists a hundred models and serves none of them has not been given a lower
 * priority number than the other providers that list the same models, and
 * that is not obvious anywhere else in the dashboard.
 */
export function CatalogSyncButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);
  const [report, setReport] = useState<ProviderReport[]>([]);

  const runSync = async () => {
    setBusy(true);
    setStatus(null);

    const result = await adminRequest<SyncResult>('/api/admin/catalog/sync', { method: 'POST' });

    if (!result.ok) {
      setStatus({ tone: 'error', text: result.error });
      setBusy(false);
      return;
    }

    const { added, updated, disabled, perProvider } = result.data;
    setReport(perProvider || []);
    setStatus({
      tone: 'success',
      text: `Synced live models: ${added} added, ${updated} updated, ${disabled} disabled.`,
    });
    setBusy(false);
    router.refresh();
  };

  return (
    <div className="flex flex-col items-start gap-2">
      <button
        type="button"
        onClick={runSync}
        disabled={busy}
        className={buttonGhostClass}
        style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
      >
        <RefreshCw className={`w-4 h-4 ${busy ? 'animate-spin' : ''}`} aria-hidden="true" />
        {busy ? 'Syncing...' : 'Sync live models'}
      </button>

      {status ? (
        <p
          role={status.tone === 'error' ? 'alert' : 'status'}
          className="text-[11px] leading-relaxed"
          style={{
            color: status.tone === 'error' ? 'var(--text-primary)' : 'var(--text-secondary)',
          }}
        >
          {status.text}
        </p>
      ) : null}

      {report.length > 0 ? (
        <div
          className="rounded-lg border p-2.5 w-full min-w-[260px]"
          style={{ borderColor: 'var(--border-color)', background: 'var(--bg-main)' }}
        >
          <p
            className="text-[10px] font-mono uppercase tracking-wider mb-2"
            style={{ color: 'var(--text-muted)' }}
          >
            Per provider
          </p>
          <ul className="space-y-1">
            {report.map((row) => (
              <li key={row.name} className="flex items-baseline justify-between gap-3 text-[11px]">
                <span className="font-mono truncate" style={{ color: 'var(--text-secondary)' }}>
                  {row.name}
                </span>
                <span className="tabular-nums" style={{ color: 'var(--text-muted)' }}>
                  {row.reachable ? (
                    <>
                      {row.serving} of {row.listed} served
                    </>
                  ) : (
                    <span className="font-mono text-[10px]" style={{ color: 'var(--warning)' }}>
                      {row.reason || 'could not be reached'}
                    </span>
                  )}
                </span>
              </li>
            ))}
          </ul>
          <p className="text-[10.5px] leading-relaxed mt-2" style={{ color: 'var(--text-muted)' }}>
            A provider only serves the models no higher-priority provider also lists. Give it
            a lower priority number to have it serve those.
          </p>
        </div>
      ) : null}
    </div>
  );
}
