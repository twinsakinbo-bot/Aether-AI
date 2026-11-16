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
      { label: 'Usage', href: '/dashboard/usage' },
      { label: 'Wallet & Top-Up', href: '/dashboard/wallet' },
      { label: 'Free Rewards', href: '/dashboard/rewards' },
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
      { label: 'Referrals (+5M)', href: '/dashboard/referrals' },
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
    <footer className="relative z-10 border-t border-[var(--border-color)] pb-10 sm:pb-12">
      <div className="max-w-6xl mx-auto px-5 sm:px-6 py-12 grid grid-cols-2 sm:grid-cols-6 gap-8 text-xs">
        <div className="col-span-2 sm:col-span-2">
          <Link href="/" className="inline-flex items-center gap-2.5 mb-3">
            <Logo size="sm" />
            <span className="font-semibold text-sm">Aether</span>
          </Link>
          <p className="leading-relaxed max-w-xs mb-4" style={{ color: 'var(--text-secondary)' }}>
            One OpenAI-compatible API for every frontier model. Pooled multi-provider routing, automatic failover, and token-accurate billing.
          </p>
          <div className="inline-flex items-center gap-2 px-2.5 py-1 rounded-full border text-[11px] font-mono" style={{ borderColor: 'var(--border-color)', background: 'var(--bg-surface)', color: 'var(--text-secondary)' }}>
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--success)]" />
            All gateway regions operational
          </div>
        </div>

        {COLUMNS.slice(0, 4).map((col) => (
          <nav key={col.heading} aria-label={col.heading}>
            <h2 className="font-mono uppercase tracking-wider text-[10px] mb-3" style={{ color: 'var(--text-muted)' }}>
              {col.heading}
            </h2>
            <ul className="space-y-2.5" style={{ color: 'var(--text-secondary)' }}>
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
        className="max-w-6xl mx-auto px-5 sm:px-6 pt-6 border-t border-[var(--border-subtle)] flex flex-wrap items-center justify-between gap-4 text-[11px]"
        style={{ color: 'var(--text-muted)' }}
      >
        <span>© {new Date().getFullYear()} Aether AI Gateway. All rights reserved.</span>
        <div className="flex items-center gap-4">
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
