import { SiteHeader } from '@/components/site/SiteHeader';
import { SiteFooter } from '@/components/site/SiteFooter';

/**
 * The shell every public page renders inside.
 *
 * It supplies the ambient background wash, the sticky header, and the footer,
 * so a page only has to describe its own content.
 */
export function GatewayShell({
  children,
  width = 'wide',
}: {
  children: React.ReactNode;
  width?: 'wide' | 'narrow' | 'full';
}) {
  const maxWidth =
    width === 'narrow' ? 'max-w-3xl' : width === 'full' ? 'max-w-7xl' : 'max-w-6xl';

  return (
    <div
      className="relative min-h-screen flex flex-col"
      style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <div className="aether-glow absolute inset-0 overflow-hidden pointer-events-none" aria-hidden="true" />
      <SiteHeader />
      <main className={`relative z-10 flex-1 w-full ${maxWidth} mx-auto px-5 sm:px-8`}>{children}</main>
      <SiteFooter />
    </div>
  );
}
