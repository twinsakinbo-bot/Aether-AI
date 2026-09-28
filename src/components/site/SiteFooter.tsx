import Link from 'next/link';
import { Logo } from '@/components/ui/Logo';

export function SiteFooter() {
  return (
    <footer className="border-t border-slate-200 dark:border-white/[0.06] py-10">
      <div className="max-w-5xl mx-auto px-6 grid grid-cols-2 sm:grid-cols-5 gap-8 text-xs">
        <div className="col-span-2 sm:col-span-1">
          <div className="flex items-center gap-2 mb-3">
            <Logo size="sm" />
            <span className="font-semibold">Aether</span>
          </div>
          <p className="text-slate-400 dark:text-[#5a5a5a] leading-relaxed">
            A calmer way to work with AI.
          </p>
        </div>

        <nav aria-label="Product">
          <h2 className="font-medium text-slate-900 dark:text-[#ededed] mb-3">Product</h2>
          <ul className="space-y-2 text-slate-500 dark:text-[#8a8a8a]">
            <li><Link href="/chat" className="hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">Open app</Link></li>
            <li><Link href="/pricing" className="hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">Pricing</Link></li>
            <li><Link href="/changelog" className="hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">Changelog</Link></li>
          </ul>
        </nav>

        <nav aria-label="Company">
          <h2 className="font-medium text-slate-900 dark:text-[#ededed] mb-3">Company</h2>
          <ul className="space-y-2 text-slate-500 dark:text-[#8a8a8a]">
            <li><Link href="/about" className="hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">About</Link></li>
            <li><Link href="/contact" className="hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">Contact</Link></li>
            <li><Link href="/settings" className="hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">Settings</Link></li>
          </ul>
        </nav>

        <nav aria-label="Account">
          <h2 className="font-medium text-slate-900 dark:text-[#ededed] mb-3">Account</h2>
          <ul className="space-y-2 text-slate-500 dark:text-[#8a8a8a]">
            <li><Link href="/login" className="hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">Sign in</Link></li>
            <li><Link href="/login?mode=signup" className="hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">Create account</Link></li>
            <li><Link href="/billing" className="hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">Billing</Link></li>
          </ul>
        </nav>

        <nav aria-label="Legal">
          <h2 className="font-medium text-slate-900 dark:text-[#ededed] mb-3">Legal</h2>
          <ul className="space-y-2 text-slate-500 dark:text-[#8a8a8a]">
            <li><Link href="/legal/terms" className="hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">Terms of Service</Link></li>
            <li><Link href="/legal/privacy" className="hover:text-slate-900 dark:hover:text-[#ededed] transition-colors">Privacy Policy</Link></li>
          </ul>
        </nav>
      </div>

      <div className="max-w-5xl mx-auto px-6 mt-10 pt-6 border-t border-slate-200 dark:border-white/[0.06] flex items-center justify-between text-[11px] text-slate-400 dark:text-[#5a5a5a]">
        <span>© {new Date().getFullYear()} Aether</span>
        <span>Built for focused work.</span>
      </div>
    </footer>
  );
}