import Link from 'next/link';
import { ArrowRight } from 'lucide-react';
import { OverviewPanel } from '@/components/dashboard/OverviewPanel';
import { QuickStart } from '@/components/dashboard/QuickStart';

/** The dashboard landing page: allowance, recent traffic, and a first request. */
export default function DashboardOverviewPage() {
  return (
    <div className="space-y-6">
      <header>
        <p className="text-[11px] font-mono uppercase tracking-wider mb-2" style={{ color: 'var(--accent)' }}>
          Overview
        </p>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight">
          Your gateway at a glance
        </h1>
        <p className="text-sm mt-2 max-w-2xl leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          How much of this month&apos;s allowance is left, and what your last requests did.
        </p>
      </header>

      <OverviewPanel />

      <QuickStart />

      <p className="text-sm" style={{ color: 'var(--text-secondary)' }}>
        Need the full request format?{' '}
        <Link
          href="/docs"
          className="inline-flex items-center gap-1 font-medium underline underline-offset-2"
          style={{ color: 'var(--accent)' }}
        >
          Read the API docs
          <ArrowRight className="w-3.5 h-3.5" aria-hidden="true" />
        </Link>
      </p>
    </div>
  );
}
