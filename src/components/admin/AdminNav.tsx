'use client';

import React from 'react';
import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { Boxes, ExternalLink, LayoutDashboard, BarChart3, Server } from 'lucide-react';

/**
 * Admin navigation.
 *
 * Renders as a sidebar on desktop and wraps cleanly on smaller viewports.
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
      className="flex flex-wrap lg:flex-nowrap lg:flex-col gap-1"
    >
      {NAV.map((item) => {
        const active = isActive(pathname, item.href, item.exact);
        const Icon = item.icon;
        return (
          <Link
            key={item.href}
            href={item.href}
            aria-current={active ? 'page' : undefined}
            className={`h-9 inline-flex items-center gap-2.5 rounded-lg px-3 text-[13.5px] font-medium whitespace-nowrap border transition-colors ${
              active ? 'aether-row-active' : 'hover:bg-[var(--bg-surface)]'
            }`}
            style={{
              color: active ? 'var(--text-primary)' : 'var(--text-secondary)',
              background: active ? 'var(--surface-raised)' : 'transparent',
              borderColor: active ? 'var(--border-color)' : 'transparent',
            }}
          >
            <Icon
              className="w-4 h-4 shrink-0"
              strokeWidth={1.5}
              style={{ color: active ? 'var(--text-primary)' : 'var(--text-muted)' }}
              aria-hidden="true"
            />
            <span>{item.label}</span>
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
        className="h-9 inline-flex items-center gap-2.5 rounded-lg px-3 text-[13.5px] font-medium whitespace-nowrap transition-colors hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
        style={{ color: 'var(--text-secondary)' }}
      >
        <ExternalLink className="w-4 h-4 shrink-0" strokeWidth={1.5} style={{ color: 'var(--text-muted)' }} aria-hidden="true" />
        <span>View site</span>
      </Link>
    </nav>
  );
}
