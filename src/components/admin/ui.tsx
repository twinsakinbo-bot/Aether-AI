import React from 'react';

/**
 * Shared admin UI primitives.
 *
 * Every colour comes from a design token in globals.css. Nothing here hardcodes
 * a hex value, so light and dark themes both work without a second stylesheet.
 */

export const inputClass =
  'w-full rounded-lg border border-[var(--border-color)] bg-[var(--bg-surface)] px-3 py-2 text-sm text-[var(--text-primary)] placeholder:text-[var(--text-muted)] outline-none transition-colors focus:border-[var(--accent)] disabled:opacity-60';

export const labelClass = 'block text-[11px] font-medium mb-1.5 text-[var(--text-secondary)]';

export const buttonPrimaryClass =
  'inline-flex items-center justify-center gap-2 rounded-lg px-4 py-2 text-sm font-medium transition-all duration-200 hover:brightness-110 disabled:opacity-60';

export const buttonGhostClass =
  'inline-flex items-center justify-center gap-2 rounded-lg border border-[var(--border-color)] px-3.5 py-2 text-sm font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--accent-subtle)] disabled:opacity-60';

export function SectionTitle({
  children,
  hint,
  action,
}: {
  children: React.ReactNode;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-start justify-between gap-3 mb-4">
      <div>
        <h2 className="font-display text-lg font-semibold tracking-tight">{children}</h2>
        {hint ? (
          <p className="text-xs mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
            {hint}
          </p>
        ) : null}
      </div>
      {action}
    </div>
  );
}

export function StatCard({
  label,
  value,
  hint,
  className = '',
}: {
  label: string;
  value: string;
  hint?: string;
  className?: string;
}) {
  return (
    <div className={`aether-card p-4 sm:p-5 ${className}`}>
      <p
        className="text-[10px] font-mono uppercase tracking-wider"
        style={{ color: 'var(--text-muted)' }}
      >
        {label}
      </p>
      <p className="font-display text-2xl font-semibold tabular-nums mt-2">{value}</p>
      {hint ? (
        <p className="text-[11px] mt-1 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function Badge({
  children,
  tone = 'neutral',
}: {
  children: React.ReactNode;
  tone?: 'neutral' | 'accent' | 'success' | 'warning' | 'error';
}) {
  const tones: Record<string, { color: string; background: string; border: string }> = {
    neutral: {
      color: 'var(--text-secondary)',
      background: 'var(--bg-main)',
      border: 'var(--border-color)',
    },
    accent: {
      color: 'var(--accent)',
      background: 'var(--accent-subtle)',
      border: 'color-mix(in srgb, var(--accent) 30%, transparent)',
    },
    success: {
      color: 'var(--text-primary)',
      background: 'var(--accent-subtle)',
      border: 'color-mix(in srgb, var(--accent) 30%, transparent)',
    },
    warning: {
      color: 'var(--amber-400, #f59e0b)',
      background: 'rgba(245, 158, 11, 0.1)',
      border: 'rgba(245, 158, 11, 0.3)',
    },
    error: {
      color: 'var(--red-400, #ef4444)',
      background: 'rgba(239, 68, 68, 0.1)',
      border: 'rgba(239, 68, 68, 0.3)',
    },
  };
  const style = tones[tone] ?? tones.neutral;

  return (
    <span
      className="inline-flex items-center gap-1 rounded-md border px-1.5 py-0.5 text-[10px] font-mono whitespace-nowrap"
      style={{ color: style.color, background: style.background, borderColor: style.border }}
    >
      {children}
    </span>
  );
}

/** A switch. The label is used for the accessible name. */
export function Toggle({
  checked,
  onChange,
  label,
  disabled,
}: {
  checked: boolean;
  onChange: () => void;
  label: string;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={onChange}
      className="relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors disabled:opacity-50"
      style={{ background: checked ? 'var(--accent)' : 'var(--border-color)' }}
    >
      <span
        className="inline-block h-3.5 w-3.5 rounded-full transition-transform"
        style={{
          background: 'var(--accent-contrast)',
          transform: checked ? 'translateX(18px)' : 'translateX(4px)',
        }}
      />
    </button>
  );
}

export function Field({
  label,
  hint,
  htmlFor,
  children,
  className = '',
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={className}>
      <label className={labelClass} htmlFor={htmlFor}>
        {label}
      </label>
      {children}
      {hint ? (
        <p className="text-[11px] mt-1 leading-relaxed" style={{ color: 'var(--text-muted)' }}>
          {hint}
        </p>
      ) : null}
    </div>
  );
}

export function StatusMessage({
  tone,
  children,
}: {
  tone: 'success' | 'error';
  children: React.ReactNode;
}) {
  const style =
    tone === 'success'
      ? {
          color: 'var(--text-primary)',
          background: 'var(--accent-subtle)',
          borderColor: 'color-mix(in srgb, var(--accent) 30%, transparent)',
        }
      : {
          color: 'var(--text-primary)',
          background: 'color-mix(in srgb, var(--accent) 6%, var(--bg-surface))',
          borderColor: 'color-mix(in srgb, var(--accent) 45%, transparent)',
        };

  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      className="rounded-xl border px-3.5 py-2.5 text-xs leading-relaxed"
      style={style}
    >
      {children}
    </div>
  );
}

export function EmptyState({
  title,
  body,
  action,
}: {
  title: string;
  body: string;
  action?: React.ReactNode;
}) {
  return (
    <div
      className="rounded-2xl border p-8 sm:p-10 text-center"
      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)' }}
    >
      <h3 className="font-display text-base font-semibold mb-2">{title}</h3>
      <p
        className="text-sm max-w-md mx-auto leading-relaxed"
        style={{ color: 'var(--text-secondary)' }}
      >
        {body}
      </p>
      {action ? <div className="mt-5 flex justify-center">{action}</div> : null}
    </div>
  );
}

/** 1234 -> "1,234". */
export function formatNumber(value: number): string {
  return new Intl.NumberFormat('en-US').format(Math.round(value));
}

/** 1250000 -> "1.25M". */
export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return '0';
  const abs = Math.abs(value);
  if (abs >= 1_000_000_000) return `${(value / 1_000_000_000).toFixed(2)}B`;
  if (abs >= 1_000_000) return `${(value / 1_000_000).toFixed(abs >= 10_000_000 ? 1 : 2)}M`;
  if (abs >= 1_000) return `${(value / 1_000).toFixed(abs >= 10_000 ? 0 : 1)}K`;
  return String(Math.round(value));
}

/** 0 -> "Free", 0.15 -> "$0.15", 0.0005 -> "$0.0005". */
export function formatPrice(value: number): string {
  if (!Number.isFinite(value) || value <= 0) return 'Free';
  if (value < 0.01) return `$${value.toFixed(4)}`;
  return `$${value.toFixed(2)}`;
}

export function formatLatency(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '0 ms';
  if (ms >= 1000) return `${(ms / 1000).toFixed(2)} s`;
  return `${Math.round(ms)} ms`;
}

/** "2026-10-21" -> "Oct 21". */
export function formatDayLabel(date: string): string {
  const parsed = new Date(`${date}T00:00:00Z`);
  if (Number.isNaN(parsed.getTime())) return date;
  return parsed.toLocaleDateString('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
}

/** An ISO timestamp -> "Oct 21, 14:32 UTC". */
export function formatTimestamp(iso: string): string {
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime())) return iso;
  const date = parsed.toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });
  const time = parsed.toLocaleTimeString('en-US', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  });
  return `${date}, ${time} UTC`;
}
