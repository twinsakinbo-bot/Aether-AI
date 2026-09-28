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
