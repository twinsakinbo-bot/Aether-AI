import { NextRequest, NextResponse } from 'next/server';
import { verifyTelegramByBotWebhook } from '@/lib/gateway/wallet';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_BOT_TOKEN = '8897157809:AAE5ig0Ipz45RP0Va58mMCzN9qjZtPTUUAg';
const DEFAULT_CHANNEL_ID = '@AetherGateway';

function getBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN || DEFAULT_BOT_TOKEN).trim();
}

function getChannelId(): string {
  return (process.env.TELEGRAM_CHANNEL_ID || DEFAULT_CHANNEL_ID).trim();
}

async function sendTelegramMessage(
  chatId: number | string,
  text: string,
  replyMarkup?: Record<string, unknown>
): Promise<void> {
  const token = getBotToken();
  if (!token) return;
  try {
    await fetch(`https://api.telegram.org/bot${token}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        chat_id: chatId,
        text,
        disable_web_page_preview: true,
        ...(replyMarkup ? { reply_markup: replyMarkup } : {}),
      }),
    });
  } catch {
    // Ignore network errors sending reply
  }
}

async function isMemberOfChannel(userId: number | string): Promise<boolean> {
  const token = getBotToken();
  const channel = getChannelId();
  if (!token || !channel) return true;
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/getChatMember?chat_id=${encodeURIComponent(channel)}&user_id=${encodeURIComponent(String(userId))}`,
      { cache: 'no-store' }
    );
    const data = (await res.json()) as {
      ok?: boolean;
      result?: { status?: string };
    };
    if (!data?.ok || !data?.result?.status) {
      // If the bot doesn't have permission to read members yet, allow verification to proceed
      return true;
    }
    const status = data.result.status;
    return status === 'creator' || status === 'administrator' || status === 'member' || status === 'restricted';
  } catch {
    return true;
  }
}

export async function POST(req: NextRequest) {
  try {
    const update = (await req.json()) as {
      message?: {
        chat?: { id?: number | string };
        from?: { id?: number | string; username?: string; first_name?: string };
        text?: string;
      };
    };

    const msg = update?.message;
    const chatId = msg?.chat?.id;
    const fromId = msg?.from?.id;
    const rawText = (msg?.text || '').trim();

    if (!chatId || !fromId || !rawText) {
      return NextResponse.json({ ok: true });
    }

    const codeMatch = rawText.match(/TG-[A-F0-9]{6}/i);

    if (codeMatch) {
      const code = codeMatch[0].toUpperCase();
      const joined = await isMemberOfChannel(fromId);

      if (!joined) {
        await sendTelegramMessage(
          chatId,
          `📢 Almost there! Please join our official developer channel @AetherGateway first, then send \`${code}\` again to claim your +50,000,000 bonus tokens.`,
          {
            inline_keyboard: [
              [{ text: '📢 1. Join @AetherGateway Channel', url: 'https://t.me/AetherGateway' }],
              [{ text: '✅ 2. Click Here to Verify Now', url: `https://t.me/Aether_AI_Gateway_Bot?start=${code}` }],
            ],
          }
        );
        return NextResponse.json({ ok: true });
      }

      const result = await verifyTelegramByBotWebhook({
        code,
        telegramUserId: fromId,
        telegramUsername: msg?.from?.username || null,
        firstName: msg?.from?.first_name || null,
      });

      await sendTelegramMessage(chatId, result.message, {
        inline_keyboard: [
          [{ text: '🚀 Open Aether Dashboard', url: 'https://obasi-ai.vercel.app/dashboard/wallet' }],
          [{ text: '📢 @AetherGateway Channel', url: 'https://t.me/AetherGateway' }],
        ],
      });
      return NextResponse.json({ ok: true });
    }

    if (/^\/(start|help|channel)/i.test(rawText)) {
      await sendTelegramMessage(
        chatId,
        `⚡ Welcome to Aether AI Gateway (@Aether_AI_Gateway_Bot)!\n\nUnlock +50,000,000 Free Bonus Tokens in 3 steps:\n1️⃣ Join our channel: https://t.me/AetherGateway\n2️⃣ Open your Wallet page: https://obasi-ai.vercel.app/dashboard/wallet\n3️⃣ Copy your TG-XXXXXX verification code and send it here (e.g. /verify TG-123456)!`,
        {
          inline_keyboard: [
            [{ text: '📢 Join @AetherGateway', url: 'https://t.me/AetherGateway' }],
            [{ text: '🔑 Get My Verification Code', url: 'https://obasi-ai.vercel.app/dashboard/wallet' }],
          ],
        }
      );
      return NextResponse.json({ ok: true });
    }

    await sendTelegramMessage(
      chatId,
      `Send your verification code in the format \`/verify TG-XXXXXX\` (or paste \`TG-XXXXXX\` from https://obasi-ai.vercel.app/dashboard/wallet) to claim your +50,000,000 bonus tokens.`
    );
    return NextResponse.json({ ok: true });
  } catch {
    return NextResponse.json({ ok: true });
  }
}

export async function GET() {
  return NextResponse.json({
    ok: true,
    bot: '@Aether_AI_Gateway_Bot',
    channel: '@AetherGateway',
    status: 'webhook_ready',
  });
}
