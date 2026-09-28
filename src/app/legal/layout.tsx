import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import { Logo } from '@/components/ui/Logo';
import { SiteFooter } from '@/components/site/SiteFooter';

export default function LegalLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#0a0a0a] text-slate-900 dark:text-[#ededed] flex flex-col">
      <header className="h-16 px-6 flex items-center justify-between border-b border-slate-200 dark:border-white/[0.06]">
        <Link href="/" className="flex items-center gap-2.5 rounded-lg py-1.5 px-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-slate-400">
          <Logo size="sm" />
          <span className="text-sm font-semibold tracking-tight">Aether</span>
        </Link>
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm text-slate-500 dark:text-[#8a8a8a] hover:text-slate-900 dark:hover:text-[#ededed] transition-colors"
        >
          <ArrowLeft className="w-4 h-4" aria-hidden="true" />
          Home
        </Link>
      </header>

      <main className="flex-1 max-w-2xl mx-auto px-6 py-14 w-full">{children}</main>

      <SiteFooter />
    </div>
  );
}