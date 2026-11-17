'use client';

import { useEffect } from 'react';

/**
 * Route-level error boundary. Catches render failures in a segment and keeps the
 * rest of the app (including the navigation shell) usable.
 */
export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[Route] Unhandled error:', error.message, error.digest ?? '');
  }, [error]);

  return (
    <div
      className="min-h-screen flex items-center justify-center px-6"
      style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <div className="max-w-md text-center">
        <p
          className="text-xs font-medium mb-3"
          style={{ color: 'var(--accent)' }}
        >
          Error
        </p>
        <h1 className="font-display text-2xl font-medium tracking-[-0.02em] mb-3">This page hit an error</h1>
        <p className="text-sm mb-7 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          We could not load this view. Nothing was charged, and your keys are untouched.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={() => reset()}
            className="btn btn-primary"
          >
            Reload
          </button>
          <a
            href="/"
            className="btn btn-ghost"
          >
            Go home
          </a>
        </div>
        {error.digest && (
          <p className="mt-6 text-[11px] font-mono" style={{ color: 'var(--text-muted)' }}>
            Ref: {error.digest}
          </p>
        )}
      </div>
    </div>
  );
}
