import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { SiteFooter } from '@/components/site/SiteFooter';

/**
 * The shell for the legal pages.
 *
 * It is deliberately plain. The terms and the privacy policy are documents, so
 * the layout keeps them narrow, readable, and free of the ambient wash the
 * marketing pages carry.
 */
export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="min-h-screen flex flex-col"
      style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <header
        className="h-16 px-5 sm:px-8 flex items-center justify-between border-b aether-glass"
        style={{ borderColor: 'var(--border-color)' }}
      >
        <Link href="/" className="flex items-center gap-2.5 rounded-lg py-1.5 px-2">
          <Logo size="sm" />
          <span className="text-sm font-medium tracking-[-0.015em]">Aether</span>
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm transition-opacity hover:opacity-70"
          style={{ color: 'var(--text-secondary)' }}
        >
          <ArrowLeft className="w-4 h-4" strokeWidth={1.5} aria-hidden="true" />
          Home
        </Link>
      </header>

      <main className="flex-1 max-w-2xl mx-auto px-5 sm:px-8 py-12 sm:py-16 w-full">
        {children}
      </main>

      <SiteFooter />
    </div>
  );
}
