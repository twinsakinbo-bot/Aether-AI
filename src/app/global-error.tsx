'use client';

import { useEffect } from 'react';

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
    <div className="min-h-screen flex items-center justify-center bg-[#0a0b0f] px-6">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-semibold text-white mb-3">Something went wrong</h1>
        <p className="text-slate-400 mb-6 leading-relaxed">
          An unexpected error interrupted this page. Your conversations are safe.
        </p>
        <div className="flex gap-3 justify-center">
          <button
            onClick={() => reset()}
            className="px-5 py-2.5 rounded-lg bg-[#0066ff] hover:bg-[#0052cc] text-white font-medium transition-colors"
          >
            Try again
          </button>
          <a
            href="/"
            className="px-5 py-2.5 rounded-lg border border-slate-700 hover:border-slate-500 text-slate-300 font-medium transition-colors"
          >
            Go home
          </a>
        </div>
        {error.digest && (
          <p className="mt-6 text-xs text-slate-600 font-mono">Ref: {error.digest}</p>
        )}
      </div>
    </div>
  );
}
