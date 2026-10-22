import type { Metadata, Viewport } from 'next';
import { Inter, Sora } from 'next/font/google';
import './globals.css';
import { ThemeProvider } from '@/components/theme/ThemeProvider';

const inter = Inter({
  subsets: ['latin'],
  variable: '--font-inter',
  display: 'swap',
});

const sora = Sora({
  subsets: ['latin'],
  weight: ['500', '600', '700'],
  variable: '--font-display',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL || 'https://obasi-ai.vercel.app'),
  title: {
    default: 'Aether — AI gateway',
    template: '%s · Aether',
  },
  description:
    'Aether is an AI gateway: one OpenAI-compatible endpoint in front of every model, with live catalogue discovery, automatic model routing, and failover between providers.',
  applicationName: 'Aether',
  keywords: [
    'AI',
    'AI gateway',
    'LLM gateway',
    'OpenAI compatible',
    'inference',
    'model routing',
    'Aether',
  ],
  authors: [{ name: 'Aether' }],
  openGraph: {
    type: 'website',
    siteName: 'Aether',
    title: 'Aether — one API for every model',
    description:
      'One OpenAI-compatible endpoint in front of every model, with automatic routing and failover between providers.',
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Aether — one API for every model',
    description:
      'One OpenAI-compatible endpoint in front of every model, with automatic routing and failover between providers.',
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
  themeColor: [
    { media: '(prefers-color-scheme: dark)', color: '#07080c' },
    { media: '(prefers-color-scheme: light)', color: '#f7f8fa' },
  ],
  width: 'device-width',
  initialScale: 1,
};

// Injected before paint so a light-mode user never sees a dark flash while
// localStorage is read. Without this the ThemeProvider's effect runs post-hydration
// and the first frame is always the server-rendered theme.
const themeInit = `
(function () {
  try {
    var saved = localStorage.getItem('aether_theme');
    var theme = saved || 'system';
    var dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
    document.documentElement.classList.toggle('dark', dark);
  } catch (e) {
    document.documentElement.classList.add('dark');
  }
})();
`;

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" suppressHydrationWarning className={`${inter.variable} ${sora.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="antialiased">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
