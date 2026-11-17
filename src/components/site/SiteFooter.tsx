import Link from 'next/link';
import { Logo } from '@/components/ui/Logo';

const COLUMNS = [
  {
    heading: 'Product',
    links: [
      { label: 'Models', href: '/models' },
      { label: 'Playground', href: '/playground' },
      { label: 'Pricing', href: '/pricing' },
      { label: 'Rankings', href: '/rankings' },
      { label: 'Status', href: '/status' },
      { label: 'Changelog', href: '/changelog' },
    ],
  },
  {
    heading: 'Developers',
    links: [
      { label: 'Documentation', href: '/docs' },
      { label: 'API keys', href: '/dashboard/api-keys' },
      { label: 'Usage & logs', href: '/dashboard/usage' },
      { label: 'Wallet & billing', href: '/dashboard/wallet' },
      { label: 'Rewards', href: '/dashboard/rewards' },
    ],
  },
  {
    heading: 'Company',
    links: [
      { label: 'About', href: '/about' },
      { label: 'Security', href: '/security' },
      { label: 'Contact', href: '/contact' },
    ],
  },
  {
    heading: 'Account',
    links: [
      { label: 'Sign in', href: '/login' },
      { label: 'Create account', href: '/login?mode=signup' },
      { label: 'Referrals', href: '/dashboard/referrals' },
      { label: 'Billing', href: '/billing' },
    ],
  },
];

export function SiteFooter() {
  return (
    <footer className="relative z-10 border-t border-[var(--border-color)] pb-12">
      <div className="max-w-6xl mx-auto px-5 sm:px-8 py-12 grid grid-cols-2 sm:grid-cols-6 gap-8 text-[13px]">
        <div className="col-span-2 sm:col-span-2">
          <Link href="/" className="inline-flex items-center gap-2 mb-3">
            <Logo size="sm" />
            <span className="font-medium text-[15px]">Aether</span>
          </Link>
          <p className="leading-relaxed max-w-xs mb-4 text-xs" style={{ color: 'var(--text-secondary)' }}>
            One OpenAI- and Anthropic-compatible API for frontier models. Multi-provider routing, canonical model slugs, and token-accurate metering.
          </p>
          <Link
            href="/status"
            className="inline-flex items-center gap-2 text-xs font-mono transition-colors hover:text-[var(--text-primary)]"
            style={{ color: 'var(--text-muted)' }}
          >
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" aria-hidden="true" />
            All gateway regions operational
          </Link>
        </div>

        {COLUMNS.map((col) => (
          <nav key={col.heading} aria-label={col.heading}>
            <h2 className="text-xs font-medium mb-3" style={{ color: 'var(--text-primary)' }}>
              {col.heading}
            </h2>
            <ul className="space-y-2.5 text-xs" style={{ color: 'var(--text-secondary)' }}>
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
        className="max-w-6xl mx-auto px-5 sm:px-8 pt-6 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-4 text-xs"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>© {new Date().getFullYear()} Aether</span>
        <div className="flex items-center gap-5">
          <Link href="/legal/terms" className="hover:text-[var(--text-primary)] transition-colors">
            Terms
          </Link>
          <Link href="/legal/privacy" className="hover:text-[var(--text-primary)] transition-colors">
            Privacy
          </Link>
          <Link href="/security" className="hover:text-[var(--text-primary)] transition-colors">
            Security
          </Link>
        </div>
      </div>
    </footer>
  );
}
