import { SiteHeader } from '@/components/site/SiteHeader';
import { SiteFooter } from '@/components/site/SiteFooter';

/**
 * The shell every public page renders inside.
 *
 * Supplies the neutral canvas, sticky header, and footer so each page can focus
 * on its own layout width ('wide', 'narrow', 'full', or full-bleed 'flush').
 */
export function GatewayShell({
  children,
  width = 'wide',
}: {
  children: React.ReactNode;
  width?: 'wide' | 'narrow' | 'full' | 'flush';
}) {
  if (width === 'flush') {
    return (
      <div
        className="relative min-h-screen flex flex-col"
        style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
      >
        <SiteHeader />
        <main className="relative z-10 flex-1 w-full">{children}</main>
        <SiteFooter />
      </div>
    );
  }

  const maxWidth =
    width === 'narrow' ? 'max-w-3xl' : width === 'full' ? 'max-w-7xl' : 'max-w-6xl';

  return (
    <div
      className="relative min-h-screen flex flex-col"
      style={{ background: 'var(--bg-main)', color: 'var(--text-primary)' }}
    >
      <SiteHeader />
      <main className={`relative z-10 flex-1 w-full ${maxWidth} mx-auto px-5 sm:px-8`}>{children}</main>
      <SiteFooter />
    </div>
  );
}
