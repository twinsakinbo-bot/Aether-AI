'use client';

import React, { useState } from 'react';
import { useRouter } from 'next/navigation';
import { RefreshCw } from 'lucide-react';
import { adminRequest } from './api';
import { buttonGhostClass } from './ui';

interface SyncResult {
  added: number;
  updated: number;
  disabled: number;
}

/**
 * Pulls the live model list from every enabled provider and rebuilds the
 * catalogue. The result is reported as counts so the operator knows what
 * changed.
 */
export function CatalogSyncButton() {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [status, setStatus] = useState<{ tone: 'success' | 'error'; text: string } | null>(null);

  const runSync = async () => {
    setBusy(true);
    setStatus(null);

    const result = await adminRequest<SyncResult>('/api/admin/catalog/sync', { method: 'POST' });

    if (!result.ok) {
      setStatus({ tone: 'error', text: result.error });
      setBusy(false);
      return;
    }

    const { added, updated, disabled } = result.data;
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
    </div>
  );
}
