import type { RequestStatus } from './types';

/**
 * Status badges for the request log.
 *
 * Success is green, failure is rose. The failover badge is amber because it
 * means the request was served by a different backend than the one that was
 * asked for.
 */

export function StatusBadge({ status }: { status: RequestStatus }) {
  const success = status === 'SUCCESS';
  return (
    <span
      className={[
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-medium border whitespace-nowrap',
        success
          ? 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30 dark:border-emerald-400/30 bg-emerald-500/10 dark:bg-emerald-400/10'
          : 'text-rose-600 dark:text-rose-400 border-rose-500/30 dark:border-rose-400/30 bg-rose-500/10 dark:bg-rose-400/10',
      ].join(' ')}
    >
      <span
        className={[
          'w-1.5 h-1.5 rounded-full',
          success ? 'bg-emerald-500 dark:bg-emerald-400' : 'bg-rose-500 dark:bg-rose-400',
        ].join(' ')}
        aria-hidden="true"
      />
      {success ? 'Success' : 'Failure'}
    </span>
  );
}

/** Marks a request that was served by a fallback provider. */
export function FailoverBadge() {
  return (
    <span
      className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-medium border whitespace-nowrap text-amber-700 dark:text-amber-300 border-amber-500/30 dark:border-amber-400/30 bg-amber-500/10 dark:bg-amber-400/10"
      title="A different backend served this request than the model that was asked for."
    >
      Failover
    </span>
  );
}

/** Active or Revoked, for API keys. */
export function KeyStateBadge({ revoked }: { revoked: boolean }) {
  return (
    <span
      className={[
        'inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-medium border whitespace-nowrap',
        revoked
          ? 'text-rose-600 dark:text-rose-400 border-rose-500/30 dark:border-rose-400/30 bg-rose-500/10 dark:bg-rose-400/10'
          : 'text-emerald-600 dark:text-emerald-400 border-emerald-500/30 dark:border-emerald-400/30 bg-emerald-500/10 dark:bg-emerald-400/10',
      ].join(' ')}
    >
      {revoked ? 'Revoked' : 'Active'}
    </span>
  );
}
