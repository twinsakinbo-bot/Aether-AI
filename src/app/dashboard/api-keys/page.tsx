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
        <p className="text-[11px] font-mono uppercase tracking-wider mb-2" style={{ color: 'var(--accent)' }}>
          API keys
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
          Keys for your applications
        </h1>
        <p className="text-sm mt-2 max-w-2xl leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Each key authorises requests to the gateway on behalf of your account. Create one per
          application so you can revoke them independently.
        </p>
      </header>

      <ApiKeysManager />
    </div>
  );
}
