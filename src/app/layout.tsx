import type { Metadata, Viewport } from 'next';
import './globals.css';
import { ThemeProvider } from '@/components/theme/ThemeProvider';

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app'),
  title: {
    default: 'Aether — AI workspace',
    template: '%s · Aether',
  },
  description:
    'Aether is a focused AI workspace: resilient multi-provider inference, specialized modes, document context, and a real code sandbox.',
  applicationName: 'Aether',
  keywords: ['AI', 'assistant', 'chat', 'workspace', 'Aether', 'LLM'],
  authors: [{ name: 'Aether' }],
  openGraph: {
    type: 'website',
    siteName: 'Aether',
    title: 'Aether — AI workspace',
    description: 'A calmer way to work with AI.',
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Aether — AI workspace',
    description: 'A calmer way to work with AI.',
  },
  icons: {
    icon: [{ url: '/icon.svg', type: 'image/svg+xml' }],
  },
  robots: {
    index: true,
    follow: true,
  },
};

export const viewport: Viewport = {
  themeColor: '#0a0a0a',
  width: 'device-width',
  initialScale: 1,
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased bg-[#0a0a0a] text-[#ededed]">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}