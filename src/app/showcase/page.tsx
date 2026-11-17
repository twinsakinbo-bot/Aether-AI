import type { Metadata } from 'next';
import Link from 'next/link';
import { ArrowLeft, Film } from 'lucide-react';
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
            <ArrowLeft className="w-3.5 h-3.5" strokeWidth={1.5} />
            Back to gateway
          </Link>

          <div
            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[11px] font-mono border"
            style={{ borderColor: 'var(--border-color)', color: 'var(--accent)' }}
          >
            <Film className="w-3.5 h-3.5" strokeWidth={1.5} />
            HyperFrames video engine
          </div>
        </div>

        <div className="mb-6">
          <h1 className="font-display text-2xl sm:text-4xl font-medium tracking-[-0.02em]">
            Cinematic overview
          </h1>
          <p className="text-sm mt-2" style={{ color: 'var(--text-secondary)' }}>
            Rendered frame-by-frame with deterministic timeline choreography.
          </p>
        </div>

        {/* 16:9 Cinema Container */}
        <div
          className="relative w-full aspect-video rounded-2xl border overflow-hidden"
          style={{ borderColor: 'var(--border-color)', background: '#0b0d14' }}
        >
          <iframe
            src="/video/hyperframes/index.html"
            title="Aether AI Gateway launch video preview"
            className="w-full h-full border-0"
            allow="autoplay"
          />
        </div>

        <div
          className="mt-8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-4 rounded-xl border text-xs"
          style={{ borderColor: 'var(--border-subtle)', background: 'var(--bg-surface)' }}
        >
          <div style={{ color: 'var(--text-muted)' }}>
            Programmatic timeline source at{' '}
            <code className="font-mono" style={{ color: 'var(--text-primary)' }}>
              /public/video/hyperframes/index.html
            </code>
            . Export 1080p MP4 via{' '}
            <code className="font-mono" style={{ color: 'var(--text-primary)' }}>
              npx hyperframes render
            </code>
            .
          </div>
          <Link
            href="/playground"
            className="btn btn-primary btn-sm whitespace-nowrap shrink-0"
          >
            Launch playground
          </Link>
        </div>
      </div>
    </GatewayShell>
  );
}
