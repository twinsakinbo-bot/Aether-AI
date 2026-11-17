import type { Metadata } from 'next';
import { ApiKeysManager } from '@/components/dashboard/ApiKeysManager';

export const metadata: Metadata = {
  title: 'API keys',
  robots: { index: false, follow: false },
};

/** Create, inspect, and revoke the keys that authorise gateway requests. */
export default function ApiKeysPage() {
  return (
    <div className="space-y-6">
      <header>
        <p className="text-xs font-mono mb-1.5" style={{ color: 'var(--accent)' }}>
          API keys
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-medium tracking-[-0.02em]">
          Keys for your applications
        </h1>
        <p className="text-sm mt-2 max-w-2xl leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Each key authorizes requests on behalf of your account. Create one per application so
          you can rotate or revoke access independently.
        </p>
      </header>

      <ApiKeysManager />
    </div>
  );
}
