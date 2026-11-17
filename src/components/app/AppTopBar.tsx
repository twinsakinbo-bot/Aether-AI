'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Logo } from '@/components/ui/Logo';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { useLiveStatus } from '@/lib/gateway/useLiveStatus';
import { ModelSearch, SearchableModel } from './ModelSearch';

/**
 * The application top bar.
 *
 * Carries top-level gateway links, command palette search, theme toggle, and
 * the live gateway operational dot.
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

  const statusColor =
    liveStatus.state === 'down'
      ? 'var(--danger)'
      : liveStatus.state === 'degraded'
        ? 'var(--warning)'
        : 'var(--success)';
  const statusLabel =
    liveStatus.state === 'down'
      ? 'Gateway offline'
      : liveStatus.state === 'degraded'
        ? 'Degraded'
        : 'Operational';

  return (
    <header
      className="sticky top-0 z-30 h-14 px-4 sm:px-6 flex items-center justify-between gap-3 border-b aether-glass"
      style={{ borderColor: 'var(--border-color)' }}
    >
      {/* Mobile Brand Link */}
      <Link href="/" className="flex md:hidden items-center gap-2 shrink-0">
        <Logo size="sm" />
        <span className="text-sm font-medium tracking-[-0.01em]" style={{ color: 'var(--text-primary)' }}>
          Aether
        </span>
      </Link>

      {/* Desktop Links */}
      <nav aria-label="Primary" className="hidden lg:flex items-center gap-6 text-[13px]">
        {NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="transition-colors hover:text-[var(--text-primary)]"
              style={{
                color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                fontWeight: active ? 500 : 400,
              }}
              aria-current={active ? 'page' : undefined}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="flex-1 flex justify-end items-center gap-3 min-w-0">
        <ModelSearch models={models} />

        <Link
          href="/status"
          className="hidden sm:inline-flex items-center gap-1.5 text-xs font-mono transition-colors hover:text-[var(--text-primary)] shrink-0 px-1"
          style={{ color: liveStatus.state === 'operational' ? 'var(--text-muted)' : statusColor }}
        >
          <span className="w-1.5 h-1.5 rounded-full shrink-0" style={{ background: statusColor }} aria-hidden="true" />
          <span>{statusLabel}</span>
        </Link>

        <ThemeToggle />
      </div>
    </header>
  );
}
