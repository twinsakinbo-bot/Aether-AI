/**
 * Formatting helpers for the dashboard.
 *
 * Dates are rendered in UTC because the usage buckets are UTC days. Rendering
 * them in the viewer's timezone would shift a bucket onto the wrong day.
 */

const numberFormat = new Intl.NumberFormat('en-US');
const compactFormat = new Intl.NumberFormat('en-US', {
  notation: 'compact',
  maximumFractionDigits: 1,
});

/** 1,234,567 */
export function formatNumber(value: number): string {
  if (!Number.isFinite(value)) return '0';
  return numberFormat.format(Math.round(value));
}

/** 1.2M, 45.3K, 820 */
export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return '0';
  if (Math.abs(value) < 1000) return numberFormat.format(Math.round(value));
  return compactFormat.format(value);
}

/** A percentage with no decimals, clamped to 0..100. */
export function formatPercent(ratio: number): string {
  if (!Number.isFinite(ratio)) return '0%';
  const pct = Math.min(100, Math.max(0, ratio * 100));
  return `${Math.round(pct)}%`;
}

/** "21 Oct 2026" for a YYYY-MM-DD day. */
export function formatDay(day: string): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    year: 'numeric',
    timeZone: 'UTC',
  }).format(date);
}

/** "21 Oct" for axis labels. */
export function formatShortDay(day: string): string {
  const date = new Date(`${day}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) return day;
  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    timeZone: 'UTC',
  }).format(date);
}

/** "21 Oct, 14:05" for a request timestamp. */
export function formatTimestamp(value: string): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return value;
  return new Intl.DateTimeFormat('en-US', {
    day: 'numeric',
    month: 'short',
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
    timeZone: 'UTC',
  }).format(date);
}

/** "3 minutes ago", "2 days ago", or "Never". */
export function formatRelativeTime(value: string | null): string {
  if (!value) return 'Never';
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return 'Never';

  const diffMs = Date.now() - date.getTime();
  const seconds = Math.round(diffMs / 1000);

  if (seconds < 60) return 'Just now';
  const minutes = Math.round(seconds / 60);
  if (minutes < 60) return `${minutes} minute${minutes === 1 ? '' : 's'} ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours} hour${hours === 1 ? '' : 's'} ago`;
  const days = Math.round(hours / 24);
  if (days < 30) return `${days} day${days === 1 ? '' : 's'} ago`;
  const months = Math.round(days / 30);
  if (months < 12) return `${months} month${months === 1 ? '' : 's'} ago`;
  return `${Math.round(months / 12)} year${Math.round(months / 12) === 1 ? '' : 's'} ago`;
}

/** "340 ms" or "1.4 s". */
export function formatLatency(ms: number): string {
  if (!Number.isFinite(ms) || ms <= 0) return '—';
  if (ms < 1000) return `${Math.round(ms)} ms`;
  return `${(ms / 1000).toFixed(1)} s`;
}

/** A plan slug as a readable name: "free" becomes "Free". */
export function formatPlanName(slug: string): string {
  if (!slug) return 'Free';
  return slug.charAt(0).toUpperCase() + slug.slice(1);
}
