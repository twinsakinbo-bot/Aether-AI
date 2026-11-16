'use client';

import React from 'react';
import { X } from 'lucide-react';

/**
 * The detail of one request.
 *
 * A row in a log answers "did it work". This answers "what happened", which
 * is the question a person actually has when a request failed or a bill looks
 * wrong.
 *
 * The backend that served the request is the operator's business. The user
 * side never passes it, and the admin side does, so the panel shows it only
 * when it was given one.
 */

export interface RequestDetailRecord {
  id: string;
  modelSlug: string;
  status: 'SUCCESS' | 'FAILURE';
  statusCode: number | null;
  latencyMs: number;
  inputTokens: number;
  outputTokens: number;
  totalTokens: number;
  fallbackTriggered: boolean;
  errorMessage: string | null;
  endpoint: string | null;
  createdAt: string;
  /** Only the operator's view carries this. */
  provider?: string | null;
  upstreamModel?: string | null;
  account?: string | null;
}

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
    dateStyle: 'medium',
    timeStyle: 'medium',
    timeZone: 'UTC',
  }).format(date);
}

export function RequestDetail({
  request,
  onClose,
}: {
  request: RequestDetailRecord;
  onClose: () => void;
}) {
  const rows: { label: string; value: React.ReactNode }[] = [
    { label: 'Model', value: <span className="font-mono text-[12px]">{request.modelSlug}</span> },
    { label: 'When', value: formatTimestamp(request.createdAt) },
    {
      label: 'Outcome',
      value: (
        <span className="inline-flex items-center gap-2">
          <span
            className="inline-flex items-center px-2 py-0.5 rounded-md text-[11px] font-medium"
            style={{
              background: request.status === 'SUCCESS' ? 'var(--success-subtle)' : 'var(--danger-subtle)',
              color: request.status === 'SUCCESS' ? 'var(--success)' : 'var(--danger)',
              border:
                request.status === 'SUCCESS'
                  ? '1px solid color-mix(in srgb, var(--success) 30%, transparent)'
                  : '1px solid color-mix(in srgb, var(--danger) 30%, transparent)',
            }}
          >
            {request.status === 'SUCCESS' ? 'Succeeded' : 'Failed'}
          </span>
          {request.statusCode !== null ? (
            <span className="font-mono text-[11px]" style={{ color: 'var(--text-muted)' }}>
              {request.statusCode}
            </span>
          ) : null}
          {request.fallbackTriggered ? (
            <span className="text-[11px]" style={{ color: 'var(--text-muted)' }}>
              served after a failover
            </span>
          ) : null}
        </span>
      ),
    },
    { label: 'Latency', value: formatLatency(request.latencyMs) },
    { label: 'Input tokens', value: formatNumber(request.inputTokens) },
    { label: 'Output tokens', value: formatNumber(request.outputTokens) },
    {
      label: 'Total tokens',
      value: <span className="font-medium">{formatNumber(request.totalTokens)}</span>,
    },
  ];

  if (request.endpoint) {
    rows.push({ label: 'Endpoint', value: <span className="font-mono text-[12px]">{request.endpoint}</span> });
  }
  if (request.provider) {
    rows.push({ label: 'Backend', value: <span className="font-mono text-[12px]">{request.provider}</span> });
  }
  if (request.upstreamModel) {
    rows.push({
      label: 'Upstream model',
      value: <span className="font-mono text-[12px]">{request.upstreamModel}</span>,
    });
  }
  if (request.account) {
    rows.push({ label: 'Account', value: <span className="font-mono text-[12px]">{request.account}</span> });
  }

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4"
      style={{ background: 'rgba(0,0,0,0.55)' }}
      role="dialog"
      aria-modal="true"
      aria-label="Request detail"
      onClick={onClose}
    >
      <div
        className="w-full max-w-lg rounded-2xl border overflow-hidden shadow-2xl"
        style={{ borderColor: 'var(--border-color)', background: 'var(--bg-elevated)' }}
        onClick={(event) => event.stopPropagation()}
      >
        <div
          className="flex items-start justify-between gap-4 px-5 py-4 border-b"
          style={{ borderColor: 'var(--border-color)' }}
        >
          <div className="min-w-0">
            <h2 className="font-display text-[15px] font-semibold">Request detail</h2>
            <p className="text-[11px] font-mono mt-0.5" style={{ color: 'var(--text-muted)' }}>
              {request.id}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 p-1.5 -mr-1.5 rounded-lg transition-colors hover:bg-[var(--bg-surface)]"
            style={{ color: 'var(--text-muted)' }}
            aria-label="Close"
          >
            <X className="w-4 h-4" aria-hidden="true" />
          </button>
        </div>

        <dl className="px-5 py-4 space-y-2.5">
          {rows.map((row) => (
            <div key={row.label} className="flex items-baseline justify-between gap-6 text-[13px]">
              <dt className="shrink-0" style={{ color: 'var(--text-muted)' }}>
                {row.label}
              </dt>
              <dd className="text-right min-w-0 truncate" style={{ color: 'var(--text-primary)' }}>
                {row.value}
              </dd>
            </div>
          ))}
        </dl>

        {request.errorMessage ? (
          <div className="px-5 pb-5">
            <p
              className="text-[10px] font-mono uppercase tracking-wider mb-1.5"
              style={{ color: 'var(--text-muted)' }}
            >
              What went wrong
            </p>
            <p
              className="text-[12.5px] leading-relaxed font-mono rounded-xl border px-3 py-2.5 break-words"
              style={{
                borderColor: 'var(--border-color)',
                background: 'var(--bg-main)',
                color: 'var(--text-secondary)',
              }}
            >
              {request.errorMessage}
            </p>
          </div>
        ) : null}
      </div>
    </div>
  );
}
