import type { Metadata } from 'next';
import { UsageExplorer } from '@/components/dashboard/UsageExplorer';

export const metadata: Metadata = {
  title: 'Usage',
  robots: { index: false, follow: false },
};

/** Token consumption, daily history, and the request log. */
export default function UsagePage() {
  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-mono mb-1.5" style={{ color: 'var(--accent)' }}>
          Usage
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em]">
          What your requests cost
        </h1>
        <p className="text-sm mt-2 max-w-2xl leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Token volume over the last 30 days, and recent requests with latency and token splits.
        </p>
      </header>

      <UsageExplorer />
    </div>
  );
}
