import type { RequestStatus } from './types';

/**
 * Status badges for the request log.
 *
 * Success uses `--success`, failure uses `--danger`, and failover uses
 * `--warning` to stay consistent across Light and Dark themes.
 */

export function StatusBadge({ status }: { status: RequestStatus }) {
  const success = status === 'SUCCESS';
  return (
    <span
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-medium border whitespace-nowrap"
      style={
        success
          ? {
              color: 'var(--success)',
              borderColor: 'color-mix(in srgb, var(--success) 32%, transparent)',
              background: 'var(--success-subtle)',
            }
          : {
              color: 'var(--danger)',
              borderColor: 'color-mix(in srgb, var(--danger) 32%, transparent)',
              background: 'var(--danger-subtle)',
            }
      }
    >
      <span
        className="w-1.5 h-1.5 rounded-full"
        style={{ background: success ? 'var(--success)' : 'var(--danger)' }}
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
      className="inline-flex items-center px-2 py-0.5 rounded-md text-[10px] font-mono font-medium border whitespace-nowrap"
      style={{
        color: 'var(--warning)',
        borderColor: 'color-mix(in srgb, var(--warning) 32%, transparent)',
        background: 'var(--warning-subtle)',
      }}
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
      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10px] font-mono font-medium border whitespace-nowrap"
      style={
        revoked
          ? {
              color: 'var(--danger)',
              borderColor: 'color-mix(in srgb, var(--danger) 32%, transparent)',
              background: 'var(--danger-subtle)',
            }
          : {
              color: 'var(--success)',
              borderColor: 'color-mix(in srgb, var(--success) 32%, transparent)',
              background: 'var(--success-subtle)',
            }
      }
    >
      {revoked ? 'Revoked' : 'Active'}
    </span>
  );
}
