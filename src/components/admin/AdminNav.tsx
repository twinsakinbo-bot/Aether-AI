'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Boxes, ExternalLink, LayoutDashboard, BarChart3, Server } from 'lucide-react';

/**
 * Admin navigation.
 *
 * The same list renders as a sidebar on desktop and as a scrollable row on
 * small screens. The active item is filled with the accent colour so the
 * current section is obvious at a glance.
 */

const NAV = [
  { href: '/admin', label: 'Overview', icon: LayoutDashboard, exact: true },
  { href: '/admin/providers', label: 'Providers', icon: Server, exact: false },
  { href: '/admin/models', label: 'Models', icon: Boxes, exact: false },
  { href: '/admin/usage', label: 'Usage', icon: BarChart3, exact: false },
];

function isActive(pathname: string, href: string, exact: boolean): boolean {
  if (exact) return pathname === href;
  return pathname === href || pathname.startsWith(`${href}/`);
}

export function AdminNav() {
  const pathname = usePathname() || '/admin';

  return (
    <nav
      aria-label="Admin sections"
      className="flex flex-wrap lg:flex-nowrap lg:flex-col gap-1.5 lg:gap-1"
    >
      {NAV.map((item) => {
        const active = isActive(pathname, item.href, item.exact);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm whitespace-nowrap border lg:border-transparent transition-colors"
            style={{
              color: active ? 'var(--accent)' : 'var(--text-secondary)',
              background: active ? 'var(--accent-subtle)' : 'transparent',
              borderColor: active
                ? 'color-mix(in srgb, var(--accent) 28%, transparent)'
                : 'var(--border-subtle)',
            }}
          >
            <Icon className="w-4 h-4" aria-hidden="true" />
            {item.label}
          </Link>
        );
      })}

      <span
        className="hidden lg:block my-2 h-px"
        style={{ background: 'var(--border-subtle)' }}
        aria-hidden="true"
      />

      <Link
        href="/"
        className="inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm whitespace-nowrap transition-colors hover:bg-[var(--accent-subtle)]"
        style={{ color: 'var(--text-muted)' }}
      >
        <ExternalLink className="w-4 h-4" aria-hidden="true" />
        View site
      </Link>
    </nav>
  );
}
