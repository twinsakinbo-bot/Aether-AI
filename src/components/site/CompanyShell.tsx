import Link from 'next/link';
import { Logo } from '@/components/ui/Logo';
import { SiteFooter } from '@/components/site/SiteFooter';

export function CompanyShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#0a0a0a] text-slate-900 dark:text-[#ededed] flex flex-col">
      <header className="h-16 px-6 flex items-center justify-between border-b border-slate-200 dark:border-white/[0.06]">
        <Link
          href="/"
          className="flex items-center gap-2.5 rounded-lg py-1.5 px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400"
        >
          <Logo size="sm" />
          <span className="text-sm font-semibold tracking-tight">Aether</span>
        </Link>
        <nav className="flex items-center gap-4 text-sm">
          <Link
            href="/pricing"
            className="text-slate-500 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed] transition-colors"
          >
            Pricing
          </Link>
          <Link
            href="/chat"
            className="text-slate-500 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed] transition-colors"
          >
            Open app
          </Link>
          <Link
            href="/login"
            className="px-3.5 py-1.5 rounded-lg bg-[#111111] dark:bg-[#ededed] text-white dark:text-[#0a0a0a] font-medium hover:opacity-90 transition-opacity"
          >
            Sign in
          </Link>
        </nav>
      </header>

      <main className="flex-1 max-w-2xl mx-auto px-6 py-14 w-full">{children}</main>

      <SiteFooter />
    </div>
  );
}