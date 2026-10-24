'use client';

import { useState } from 'react';
import { RequestDetail } from '@/components/gateway/RequestDetail';
import type { RecentGatewayRequest } from './types';

/**
 * The operator's request log.
 *
 * A row is a summary and a click is the whole story: which account, which
 * key, which backend, what the upstream model was called, and what the
 * provider said when it failed.
 */

function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

function formatLatency(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(2)} s`;
}

function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }).format(date);
}

export function AdminUsageTable({ requests }: { requests: RecentGatewayRequest[] }) {
  const [selected, setSelected] = useState<RecentGatewayRequest | null>(null);

  if (requests.length === 0) {
    return (
      <div
        className="rounded-2xl border p-6 text-sm"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
      >
        <p style={{ color: 'var(--text-secondary)' }}>No requests recorded yet.</p>
      </div>
    );
  }

  return (
    <>
      <div
        className="rounded-2xl border overflow-hidden"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
      >
        <div className="overflow-x-auto">
          <table className="w-full min-w-[520px] md:min-w-[860px] text-sm">
            <thead>
              <tr style={{ borderBottom: '1px solid var(--border-color)' }}>
                {[
                  { label: 'Time', align: 'left', hide: false },
                  { label: 'Account', align: 'left', hide: false },
                  { label: 'Model', align: 'left', hide: false },
                  { label: 'Provider', align: 'left', hide: true },
                  { label: 'Status', align: 'left', hide: false },
                  { label: 'Latency', align: 'left', hide: false },
                  { label: 'Tokens', align: 'right', hide: false },
                ].map((column) => (
                  <th
                    key={column.label}
                    className={`text-${column.align} font-mono uppercase tracking-wider text-[10px] px-4 py-3 whitespace-nowrap ${
                      column.hide ? 'hidden md:table-cell' : ''
                    }`}
                    style={{ color: 'var(--text-muted)' }}
                  >
                    {column.label}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {requests.map((request) => (
                <tr
                  key={request.id}
                  style={{ borderTop: '1px solid var(--border-subtle)' }}
                  className="align-middle cursor-pointer transition-colors hover:bg-[var(--bg-main)]"
                  onClick={() => setSelected(request)}
                  tabIndex={0}
                  onKeyDown={(event) => {
                    if (event.key === 'Enter' || event.key === ' ') {
                      event.preventDefault();
                      setSelected(request);
                    }
                  }}
                  aria-label={`Open the detail of the request for ${request.modelSlug}`}
                >
                  <td className="px-4 py-3">
                    <span className="font-mono text-[11px] whitespace-nowrap">
                      {formatTimestamp(request.createdAt)}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className="font-mono text-[11px] block max-w-[180px] truncate"
                      style={{ color: 'var(--text-secondary)' }}
                      title={request.account || undefined}
                    >
                      {request.account || 'no account'}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-[11px] block max-w-[220px] truncate">
                      {request.modelSlug}
                    </span>
                  </td>
                  <td className="px-4 py-3 hidden md:table-cell">
                    <span className="font-mono text-[11px]" style={{ color: 'var(--text-secondary)' }}>
                      {request.provider}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span
                      className="inline-flex items-center gap-1.5 font-mono text-[11px]"
                      style={{
                        color: request.status === 'SUCCESS' ? 'var(--accent)' : 'var(--text-secondary)',
                      }}
                    >
                      {request.statusCode ?? request.status}
                      {request.fallbackTriggered ? (
                        <span style={{ color: 'var(--text-muted)' }}>failover</span>
                      ) : null}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    <span className="font-mono text-[11px] tabular-nums whitespace-nowrap">
                      {formatLatency(request.latencyMs)}
                    </span>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <span className="font-mono text-[11px] tabular-nums whitespace-nowrap">
                      {formatNumber(request.totalTokens)}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {selected ? (
        <RequestDetail
          request={{
            id: selected.id,
            modelSlug: selected.modelSlug,
            status: selected.status === 'FAILURE' ? 'FAILURE' : 'SUCCESS',
            statusCode: selected.statusCode,
            latencyMs: selected.latencyMs,
            inputTokens: selected.inputTokens,
            outputTokens: selected.outputTokens,
            totalTokens: selected.totalTokens,
            fallbackTriggered: selected.fallbackTriggered,
            errorMessage: selected.errorMessage,
            endpoint: selected.endpoint,
            createdAt: selected.createdAt,
            provider: selected.provider,
            upstreamModel: selected.upstreamModel,
            account: selected.account,
          }}
          onClose={() => setSelected(null)}
        />
      ) : null}
    </>
  );
}
