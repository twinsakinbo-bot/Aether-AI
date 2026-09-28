import Link from 'next/link';
import { prisma } from '@/lib/db/prisma';
import { Logo } from '@/components/ui/Logo';
import { MarkdownRenderer } from '@/components/chat/MarkdownRenderer';

export const dynamic = 'force-dynamic';
export const runtime = 'nodejs';

interface SharedMessage {
  id: string;
  role: string;
  content: string;
}

export default async function SharedChatPage({
  params,
}: {
  params: Promise<{ shareId: string }>;
}) {
  const { shareId } = await params;

  let conversation: { title: string; messages: SharedMessage[] } | null = null;
  try {
    const found = await prisma.conversation.findFirst({
      where: { shareId, isPublic: true },
      include: { messages: { orderBy: { createdAt: 'asc' } } },
    });
    if (found) {
      conversation = { title: found.title, messages: found.messages };
    }
  } catch {
    conversation = null;
  }

  return (
    <div className="min-h-screen bg-[#fafafa] dark:bg-[#0a0a0a] text-slate-900 dark:text-[#ededed]">
      <header className="h-14 px-6 flex items-center justify-between border-b border-slate-200 dark:border-white/[0.06]">
        <Link href="/" className="flex items-center gap-2.5">
          <Logo size="sm" />
          <span className="text-sm font-semibold tracking-tight">Aether</span>
        </Link>
        <span className="text-[11px] uppercase tracking-wider text-slate-400">Shared chat</span>
      </header>

      <main className="max-w-3xl mx-auto px-6 py-10">
        {!conversation ? (
          <div className="text-center py-24">
            <h1 className="text-lg font-medium mb-2">This conversation is unavailable</h1>
            <p className="text-sm text-slate-500 dark:text-[#8a8a8a]">
              The link may have been revoked or never existed.
            </p>
          </div>
        ) : (
          <>
            <h1 className="text-xl font-medium tracking-tight mb-8">{conversation.title}</h1>
            <div className="space-y-8">
              {conversation.messages.map((msg) =>
                msg.role === 'user' ? (
                  <div key={msg.id} className="flex justify-end">
                    <div className="max-w-[80%] rounded-2xl bg-slate-100 dark:bg-[#1e1e1e] px-5 py-2.5 text-sm whitespace-pre-wrap leading-relaxed">
                      {msg.content}
                    </div>
                  </div>
                ) : (
                  <div key={msg.id} className="text-sm leading-relaxed">
                    <MarkdownRenderer content={msg.content} />
                  </div>
                )
              )}
            </div>
          </>
        )}
      </main>
    </div>
  );
}