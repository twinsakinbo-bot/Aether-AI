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
    <div className="min-h-screen flex items-center justify-center bg-[#0a0b0f] px-6">
      <div className="max-w-md text-center">
        <h1 className="text-2xl font-semibold text-white mb-3">This page hit an error</h1>
        <p className="text-slate-400 mb-6 leading-relaxed">
          We could not load this view. Your saved conversations are unaffected.
        </p>
        <div className="flex gap-3 justify-center">
          <button
            onClick={() => reset()}
            className="px-5 py-2.5 rounded-lg bg-[#0066ff] hover:bg-[#0052cc] text-white font-medium transition-colors"
          >
            Reload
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
