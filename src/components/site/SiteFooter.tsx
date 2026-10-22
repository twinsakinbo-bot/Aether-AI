import Link from 'next/link';
import { Logo } from '@/components/ui/Logo';

const COLUMNS = [
  {
    heading: 'Product',
    links: [
      { label: 'Models', href: '/models' },
      { label: 'Playground', href: '/playground' },
      { label: 'Pricing', href: '/pricing' },
      { label: 'Changelog', href: '/changelog' },
    ],
  },
  {
    heading: 'Developers',
    links: [
      { label: 'Documentation', href: '/docs' },
      { label: 'API keys', href: '/dashboard/api-keys' },
      { label: 'Usage', href: '/dashboard/usage' },
      { label: 'Dashboard', href: '/dashboard' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { label: 'About', href: '/about' },
      { label: 'Contact', href: '/contact' },
      { label: 'Settings', href: '/settings' },
    ],
  },
  {
    heading: 'Account',
    links: [
      { label: 'Sign in', href: '/login' },
      { label: 'Create account', href: '/login?mode=signup' },
      { label: 'Billing', href: '/billing' },
    ],
  },
  {
    heading: 'Legal',
    links: [
      { label: 'Terms of Service', href: '/legal/terms' },
      { label: 'Privacy Policy', href: '/legal/privacy' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="relative z-10 border-t border-[var(--border-color)]">
      <div className="max-w-6xl mx-auto px-6 py-12 grid grid-cols-2 sm:grid-cols-5 gap-8 text-xs">
        <div className="col-span-2 sm:col-span-1">
          <Link href="/" className="inline-flex items-center gap-2 mb-3">
            <Logo size="sm" />
            <span className="font-semibold">Aether</span>
          </Link>
          <p className="leading-relaxed" style={{ color: 'var(--text-muted)' }}>
            One API for every model.
          </p>
        </div>

        {COLUMNS.map((col) => (
          <nav key={col.heading} aria-label={col.heading}>
            <h2 className="font-medium mb-3">{col.heading}</h2>
            <ul className="space-y-2" style={{ color: 'var(--text-secondary)' }}>
              {col.links.map((link) => (
                <li key={link.href}>
                  <Link
                    href={link.href}
                    className="transition-colors hover:text-[var(--text-primary)]"
                  >
                    {link.label}
                  </Link>
                </li>
              ))}
            </ul>
          </nav>
        ))}
      </div>

      <div
        className="max-w-6xl mx-auto px-6 mt-4 pt-6 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-3 text-[11px]"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>© {new Date().getFullYear()} Aether</span>
        <span>Built for focused work.</span>
      </div>
    </footer>
  );
}
