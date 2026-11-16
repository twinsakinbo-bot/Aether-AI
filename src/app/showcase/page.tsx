import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Play, Sparkles } from 'lucide-react';
import { GatewayShell } from '@/components/site/GatewayShell';

export const metadata: Metadata = {
  title: 'Cinematic Showcase',
  description: 'Interactive launch presentation and video overview of Aether AI Gateway.',
};

export default function ShowcasePage() {
  return (
    <GatewayShell width="wide">
      <div className="pt-10 sm:pt-16 pb-24 sm:pb-32">
        <div className="flex items-center justify-between gap-4 mb-8">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 text-xs font-medium transition-colors hover:opacity-75"
            style={{ color: 'var(--text-secondary)' }}
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            Back to Gateway
          </Link>

          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border"
            style={{ borderColor: 'var(--border-color)', color: 'var(--accent)' }}
          >
            <Sparkles className="w-3 h-3" />
            HyperFrames Video Engine
          </div>
        </div>

        <div className="mb-6">
          <h1 className="font-display text-2xl sm:text-4xl font-bold tracking-tight">
            Cinematic Overview
          </h1>
          <p className="text-sm mt-2" style={{ color: 'var(--text-secondary)' }}>
            Rendered frame-by-frame with deterministic timeline choreography.
          </p>
        </div>

        {/* 16:9 Cinema Container */}
        <div
          className="relative w-full aspect-video rounded-2xl border overflow-hidden shadow-2xl"
          style={{ borderColor: 'var(--border-color)', background: '#060709' }}
        >
          <iframe
            src="/video/hyperframes/index.html"
            title="Aether AI Gateway HyperFrames Video"
            className="w-full h-full border-0"
            allow="autoplay"
          />
        </div>

        <div className="mt-8 flex flex-col sm:flex-row items-center justify-between gap-4 p-4 rounded-xl border text-xs" style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' }}>
          <div style={{ color: 'var(--text-muted)' }}>
            Programmatic video project located at <code className="font-mono text-[var(--text-primary)]">/public/video/hyperframes/index.html</code>. Ready for 1080p MP4 rendering via <code className="font-mono text-[var(--text-primary)]">npx hyperframes render</code>.
          </div>
          <Link
            href="/playground"
            className="px-4 py-2 rounded-lg font-medium whitespace-nowrap transition-opacity hover:opacity-90"
            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            Launch Playground
          </Link>
        </div>
      </div>
    </GatewayShell>
  );
}
