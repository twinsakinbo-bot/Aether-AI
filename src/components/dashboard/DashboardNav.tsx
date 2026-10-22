'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { BookOpen, Cpu, Layers } from 'lucide-react';

const TABS = [
  { label: 'Overview', href: '/dashboard' },
  { label: 'API keys', href: '/dashboard/api-keys' },
  { label: 'Usage', href: '/dashboard/usage' },
];

const EXTERNAL = [
  { label: 'Models', href: '/models', icon: Cpu },
  { label: 'Playground', href: '/playground', icon: Layers },
  { label: 'Docs', href: '/docs', icon: BookOpen },
];

function isActive(pathname: string, href: string): boolean {
  if (href === '/dashboard') return pathname === '/dashboard';
  return pathname === href || pathname.startsWith(`${href}/`);
}

/** The dashboard sub-navigation. */
export function DashboardNav() {
  const pathname = usePathname();

  return (
    <div
      className="relative z-10 border-b"
      style={{ borderColor: 'var(--border-color)', background: 'var(--bg-sidebar)' }}
    >
      <nav
        aria-label="Dashboard"
        className="w-full max-w-6xl mx-auto px-5 sm:px-8 flex items-center gap-4 overflow-x-auto"
      >
        <div className="flex items-center gap-1 shrink-0">
          {TABS.map((tab) => {
            const active = isActive(pathname, tab.href);
            return (
              <Link
                key={tab.href}
                href={tab.href}
                aria-current={active ? 'page' : undefined}
                className="px-3 py-3 text-sm font-medium whitespace-nowrap border-b-2 transition-colors"
                style={{
                  color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
                  borderColor: active ? 'var(--accent)' : 'transparent',
                }}
              >
                {tab.label}
              </Link>
            );
          })}
        </div>

        <div className="ml-auto flex items-center gap-1 shrink-0 pl-4">
          {EXTERNAL.map((item) => {
            const Icon = item.icon;
            return (
              <Link
                key={item.href}
                href={item.href}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium whitespace-nowrap transition-colors hover:bg-[var(--accent-subtle)]"
                style={{ color: 'var(--text-secondary)' }}
              >
                <Icon className="w-3.5 h-3.5" aria-hidden="true" />
                {item.label}
              </Link>
            );
          })}
        </div>
      </nav>
    </div>
  );
}
