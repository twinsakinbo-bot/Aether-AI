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
          className="text-[11px] font-mono uppercase tracking-wider mb-3"
          style={{ color: 'var(--accent)' }}
        >
          Error
        </p>
        <h1 className="font-display text-2xl font-semibold mb-3">This page hit an error</h1>
        <p className="text-sm mb-7 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          We could not load this view. Nothing was charged, and your keys are untouched.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <button
            onClick={() => reset()}
            className="inline-flex items-center px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
            style={{
              background: 'var(--accent)',
              color: 'var(--accent-contrast)',
              boxShadow: '0 8px 24px -8px rgba(0, 102, 255, 0.7)',
            }}
          >
            Reload
          </button>
          <a
            href="/"
            className="inline-flex items-center px-5 py-2.5 rounded-xl border text-sm font-medium transition-colors"
            style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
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
