import type { Metadata, Viewport } from 'next';
import localFont from 'next/font/local';
import './globals.css';
import { ThemeProvider } from '@/components/theme/ThemeProvider';
import { BuildGuard } from '@/components/gateway/BuildGuard';
import { SITE_URL } from '@/lib/config/site';

const geistSans = localFont({
  src: './fonts/Geist-latin.woff2',
  weight: '400 600',
  style: 'normal',
  variable: '--font-geist-sans',
  display: 'swap',
});

const geistMono = localFont({
  src: './fonts/GeistMono-latin.woff2',
  weight: '400 500',
  style: 'normal',
  variable: '--font-geist-mono',
  display: 'swap',
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: {
    default: 'Aether · Unified AI Gateway',
    template: '%s · Aether',
  },
  description:
    'One OpenAI- and Anthropic-compatible endpoint that collapses multi-provider listings onto canonical model slugs with automatic failover.',
  applicationName: 'Aether',
  keywords: [
    'AI gateway',
    'LLM gateway',
    'OpenAI compatible',
    'Anthropic compatible',
    'model routing',
    'failover',
    'Aether',
  ],
  authors: [{ name: 'Aether' }],
  openGraph: {
    type: 'website',
    siteName: 'Aether',
    title: 'Aether · One API for every frontier model',
    description:
      'One OpenAI- and Anthropic-compatible endpoint with canonical model slugs and automatic failover.',
    url: '/',
  },
  twitter: {
    card: 'summary_large_image',
    title: 'Aether · One API for every frontier model',
    description:
      'One OpenAI- and Anthropic-compatible endpoint with canonical model slugs and automatic failover.',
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
    { media: '(prefers-color-scheme: dark)', color: '#0b0d14' },
    { media: '(prefers-color-scheme: light)', color: '#f5f7fa' },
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
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable}`}>
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInit }} />
      </head>
      <body className="antialiased">
        <ThemeProvider>
          <BuildGuard />
          {children}
        </ThemeProvider>
      </body>
    </html>
  );
}
