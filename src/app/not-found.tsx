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
        <p className="text-xs font-mono tabular-nums mb-3" style={{ color: 'var(--accent)' }}>
          404
        </p>
        <h1 className="font-display text-2xl font-medium tracking-[-0.02em] mb-3">Page not found</h1>
        <p className="text-sm mb-7 leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          That page does not exist, or it has moved.
        </p>
        <div className="flex flex-wrap items-center justify-center gap-3">
          <Link
            href="/"
            className="btn btn-primary"
          >
            Back to Aether
          </Link>
          <Link
            href="/models"
            className="btn btn-ghost"
          >
            Browse the models
          </Link>
        </div>
      </div>
    </div>
  );
}
