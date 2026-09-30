import Link from 'next/link';

export default function NotFound() {
  return (
    <div className="min-h-screen flex items-center justify-center bg-[#0a0b0f] px-6">
      <div className="max-w-md text-center">
        <p className="text-[#00d4ff] font-mono text-sm mb-3">404</p>
        <h1 className="text-2xl font-semibold text-white mb-3">Page not found</h1>
        <p className="text-slate-400 mb-6 leading-relaxed">
          That page does not exist or has been moved.
        </p>
        <Link
          href="/"
          className="inline-block px-5 py-2.5 rounded-lg bg-[#0066ff] hover:bg-[#0052cc] text-white font-medium transition-colors"
        >
          Back to Aether
        </Link>
      </div>
    </div>
  );
}
