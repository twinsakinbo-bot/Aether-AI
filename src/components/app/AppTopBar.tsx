'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { ThemeToggle } from '@/components/theme/ThemeToggle';
import { ModelSearch, SearchableModel } from './ModelSearch';

/**
 * The application top bar.
 *
 * It carries the way out of the application, the way to another page, and the
 * model search. Nothing else, because everything else is the page's job.
 */

const NAV = [
  { label: 'Home', href: '/' },
  { label: 'Models', href: '/models' },
  { label: 'Docs', href: '/docs' },
  { label: 'Pricing', href: '/pricing' },
];

export function AppTopBar({ models = [] }: { models?: SearchableModel[] }) {
  const pathname = usePathname();

  return (
    <header
      className="sticky top-0 z-30 h-14 px-4 sm:px-5 flex items-center gap-4 border-b aether-glass"
      style={{ borderColor: 'var(--border-color)' }}
    >
      <nav aria-label="Primary" className="hidden lg:flex items-center gap-5 text-sm">
        {NAV.map((item) => {
          const active = pathname === item.href;
          return (
            <Link
              key={item.href}
              href={item.href}
              className="transition-colors hover:opacity-70"
              style={{ color: active ? 'var(--text-primary)' : 'var(--text-secondary)' }}
              aria-current={active ? 'page' : undefined}
            >
              {item.label}
            </Link>
          );
        })}
      </nav>

      <div className="flex-1 flex justify-center sm:justify-end items-center gap-2 sm:gap-3">
        <ModelSearch models={models} />
        <ThemeToggle />
      </div>
    </header>
  );
}
