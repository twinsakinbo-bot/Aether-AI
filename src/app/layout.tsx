import type { Metadata } from 'next';
import './globals.css';

export const metadata: Metadata = {
  title: 'Aether AI — Modern AI Assistant',
  description: 'Fast, intelligent, resilient AI assistant powered by Groq, Cerebras, and OpenRouter.',
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="antialiased bg-[#090b10] text-slate-100">{children}</body>
    </html>
  );
}
