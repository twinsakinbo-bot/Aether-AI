'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Gift, Plus } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useLiveStatus } from '@/lib/gateway/useLiveStatus';
import { ModelSearch, SearchableModel } from './ModelSearch';

/**
 * The application top bar.
 *
 * Carries quick navigation, live API operational indicator, rewards shortcut,
 * and command palette search.
 */

const NAV = [
  { label: 'Home', href: '/' },
  { label: 'Models', href: '/models' },
  { label: 'Rankings', href: '/rankings' },
  { label: 'Status', href: '/status' },
  { label: 'Docs', href: '/docs' },
];

export function AppTopBar({ models = [] }: { models?: SearchableModel[] }) {
  const pathname = usePathname();
  const liveStatus = useLiveStatus();

  const pillColor =
    liveStatus.state === 'down'
      ? 'var(--danger)'
      : liveStatus.state === 'degraded'
        ? 'var(--warning)'
        : 'var(--success)';
  const pillBg =
    liveStatus.state === 'down'
      ? 'var(--danger-subtle)'
      : liveStatus.state === 'degraded'
        ? 'var(--warning-subtle)'
        : 'var(--success-subtle)';
  const pillLabel =
    liveStatus.state === 'down'
      ? 'API Offline'
      : liveStatus.state === 'degraded'
        ? 'API Degraded'
        : 'API Online';

  return (
    <header
      className="sticky top-0 z-30 h-14 px-3 sm:px-5 flex items-center justify-between gap-2 sm:gap-4 border-b aether-glass"
      style={{ borderColor: 'var(--border-color)' }}
    >
      {/* Mobile Brand Link */}
      <Link href="/" className="flex md:hidden items-center gap-2 shrink-0">
        <Logo size="sm" />
        <span className="text-xs font-semibold tracking-tight">Aether</span>
      </Link>

      {/* Desktop Links */}
      <nav aria-label="Primary" className="hidden lg:flex items-center gap-5 text-xs font-medium">
        {NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="transition-colors hover:text-[var(--text-primary)]"
              style={{
                color: active ? 'var(--accent)' : 'var(--text-secondary)',
                fontWeight: active ? 600 : 500,
              }}
              aria-current={active ? 'page' : undefined}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="flex-1 flex justify-end items-center gap-2 sm:gap-2.5 min-w-0">
        <ModelSearch models={models} />

        {/* Free Rewards Quick Pill */}
        <Link
          href="/dashboard/rewards"
          className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-mono transition-colors hover:opacity-90 shrink-0"
          style={{
            borderColor: 'var(--border-strong)',
            background: 'var(--accent-subtle)',
            color: 'var(--accent)',
          }}
          title="Free Bonus Tokens & Referrals"
        >
          <Gift className="w-3.5 h-3.5" aria-hidden="true" />
          <span>+50M Bonus</span>
          <Plus className="w-3 h-3 opacity-80" aria-hidden="true" />
        </Link>

        {/* Live API Status Pill */}
        <Link
          href="/status"
          className="hidden sm:inline-flex items-center gap-1.5 h-8 px-2.5 rounded-lg border text-xs font-medium transition-colors hover:opacity-90 shrink-0"
          style={{
            borderColor: `color-mix(in srgb, ${pillColor} 30%, transparent)`,
            background: pillBg,
            color: pillColor,
          }}
        >
          <span className="w-1.5 h-1.5 rounded-full" style={{ background: pillColor }} />
          <span>{pillLabel}</span>
        </Link>

        <ThemeToggle />
      </div>
    </header>
  );
}
