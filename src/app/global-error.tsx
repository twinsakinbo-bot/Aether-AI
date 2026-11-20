'use client';

import { useEffect } from 'react';
import './globals.css';

/**
 * Global error boundary.
 *
 * The app had no error boundary at all, so any uncaught render error replaced
 * the entire page with a blank white screen and the user had no way back. On a
 * shared production deployment that reads as "the site is down".
 */
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    // Surface the real cause in the logs; the UI stays generic on purpose.
    console.error('[App] Unhandled error:', error.message, error.digest ?? '');
  }, [error]);

  return (
    <html lang="en">
      <body className="antialiased">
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
            <h1 className="font-display text-2xl font-medium tracking-[-0.02em] mb-3">Something went wrong</h1>
            <p className="text-sm mb-7 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              An unexpected error interrupted this page. Nothing was charged.
            </p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                onClick={() => reset()}
                className="inline-flex items-center px-5 py-2.5 rounded-xl text-sm font-medium transition-colors hover:opacity-90"
                style={{
                  background: 'var(--accent)',
                  color: 'var(--accent-contrast)',
                }}
              >
                Try again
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
      </body>
    </html>
  );
}
