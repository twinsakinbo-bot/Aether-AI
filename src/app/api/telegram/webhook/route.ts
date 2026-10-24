import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/gateway/auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface TelegramUpdate {
  message?: {
    chat?: { id: number; username?: string };
    from?: { id: number; username?: string; first_name?: string };
    text?: string;
  };
  action?: string;
  broadcastMessage?: string;
}

async function sendTelegramMessage(chatId: string | number, text: string) {
  const token = process.env.TELEGRAM_BOT_TOKEN;
  if (!token) return false;
  try {
    const res = await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        parse_mode: 'Markdown',
      }),
    });
    return res.ok;
  } catch {
    return false;
  }
}

export async function POST(req: NextRequest) {
  let body: TelegramUpdate;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  // Admin broadcast mode: broadcast flash deals / announcements to TELEGRAM_CHANNEL_ID
  if (body.action === 'broadcast') {
    const admin = await requireAdmin(req);
    if (!admin) {
      return NextResponse.json({ error: 'Admin access required.' }, { status: 403 });
    }
    const channelId = process.env.TELEGRAM_CHANNEL_ID || '@AetherGateway';
    const text =
      body.broadcastMessage?.trim() ||
      '⚡ *Aether Flash Sale*: Top up $3 today in your dashboard Wallet and unlock *30,000,000 bonus tokens* + full Pro/Metered flagship model access!';
    const sent = await sendTelegramMessage(channelId, text);
    return NextResponse.json({
      ok: true,
      sent,
      channelId,
      message: sent
        ? 'Broadcast sent to Telegram channel.'
        : 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHANNEL_ID in .env to push live Telegram broadcasts.',
    });
  }

  // Standard Telegram Bot Webhook update
  const chatId = body.message?.chat?.id;
  const text = (body.message?.text || '').trim();
  const username = body.message?.from?.username ? `@${body.message.from.username}` : 'developer';

  if (chatId && text) {
    const channelUrl = process.env.TELEGRAM_CHANNEL_URL || 'https://t.me/AetherGateway';
    const siteUrl = process.env.NEXT_PUBLIC_SITE_URL || 'https://aether-ai.is-a.bot';

    if (text.startsWith('/start') || text.startsWith('/verify')) {
      const reply = [
        `👋 Welcome to *Aether Gateway*, ${username}!`,
        '',
        '🎁 *How to claim your 50,000,000 Free-Tier Bonus Tokens:*',
        `1. Join our official developer channel: ${channelUrl}`,
        `2. Open your dashboard wallet: ${siteUrl}/dashboard/wallet`,
        '3. Enter your Telegram handle and your `TG-XXXXXX` verification code shown on the Wallet page.',
        '',
        '⚡ *Want Flagship Metered Models + 30 RPM?*',
        'Use the *$3 Flash Top-Up* in your Wallet to unlock *30,000,000 reserve tokens* and instant access to all metered models!',
      ].join('\n');
      await sendTelegramMessage(chatId, reply);
    }
  }

  return NextResponse.json({ ok: true });
}
