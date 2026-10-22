import Link from 'next/link';
import { Logo } from '@/components/ui/Logo';

export default function NotFound() {
  return (
    <div
      className="min-h-screen flex items-center justify-center px-6"
      style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <div className="max-w-md text-center">
        <div className="flex justify-center mb-5">
          <Logo size="md" />
        </div>
        <p className="text-[11px] font-mono uppercase tracking-wider mb-3" style={{ color: 'var(--accent)' }}>
          404
        </p>
        <h1 className="font-display text-2xl font-semibold mb-3">Page not found</h1>
        <p className="text-sm mb-7 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          That page does not exist, or it has moved.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center px-5 py-2.5 rounded-xl text-sm font-medium transition-all duration-200 hover:brightness-110"
            style={{
              background: 'var(--accent)',
              color: 'var(--accent-contrast)',
              boxShadow: '0 8px 24px -8px rgba(0, 102, 255, 0.7)',
            }}
          >
            Back to Aether
          </Link>
          <Link
            href="/models"
            className="inline-flex items-center px-5 py-2.5 rounded-xl border text-sm font-medium transition-colors"
            style={{ borderColor: 'var(--border-color)', color: 'var(--text-primary)' }}
          >
            Browse the models
          </Link>
        </div>
      </div>
    </div>
  );
}
