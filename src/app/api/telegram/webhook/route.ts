import { createHash, timingSafeEqual } from 'crypto';
import { NextRequest, NextResponse } from 'next/server';
import { verifyTelegramByBotWebhook } from '@/lib/gateway/wallet';
import {
  QUESTS,
  completeQuest,
  redeemCode,
  userIdForTelegramChat,
} from '@/lib/gateway/quests';
import { checkRateLimit, getClientIp } from '@/lib/security/rate-limiter';
import { SITE_URL } from '@/lib/config/site';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const DEFAULT_CHANNEL_ID = '@AetherGateway';
const BASE_SITE_URL = SITE_URL.replace(/\/$/, '');

function getBotToken(): string {
  return (process.env.TELEGRAM_BOT_TOKEN || '').trim();
}

function getWebhookSecret(): string {
  return (process.env.TELEGRAM_WEBHOOK_SECRET || '').trim();
}

function getChannelId(): string {
  return (process.env.TELEGRAM_CHANNEL_ID || DEFAULT_CHANNEL_ID).trim();
}

function verifyWebhookSecret(provided: string | null, expected: string): boolean {
  if (!provided || !expected) return false;
  const hashA = createHash('sha256').update(provided).digest();
  const hashB = createHash('sha256').update(expected).digest();
  return timingSafeEqual(hashA, hashB);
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
      signal: AbortSignal.timeout(8_000),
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
  if (!token || !channel) return false;
  try {
    const res = await fetch(
      `https://api.telegram.org/bot${token}/getChatMember?chat_id=${encodeURIComponent(channel)}&user_id=${encodeURIComponent(String(userId))}`,
      { cache: 'no-store', signal: AbortSignal.timeout(8_000) }
    );
    if (!res.ok) return false;
    const data = (await res.json()) as {
      ok?: boolean;
      result?: { status?: string };
    };
    if (!data?.ok || !data?.result?.status) {
      return false;
    }
    const status = data.result.status;
    return status === 'creator' || status === 'administrator' || status === 'member' || status === 'restricted';
  } catch {
    return false;
  }
}

/** The quest list as the bot shows it. */
function questListText(linked: boolean): string {
  const lines = QUESTS.map((q) => {
    const reward = `+${(q.rewardTokens / 1_000_000).toFixed(0)}M tokens`;
    const flag = q.daily ? ' (daily)' : '';
    return `• ${q.name}${flag}: ${reward}`;
  });
  const head = linked
    ? '⚡ Your quests:'
    : '⚡ Quests unlock once your Telegram is linked. Send your TG-XXXXXX code from the Wallet page first.';
  return `${head}\n${lines.join('\n')}\n\nUse /daily for your daily check-in and /code <AETHR-XXXXXX> to redeem a quest reward. The same code can be redeemed on the site at ${BASE_SITE_URL}/dashboard/rewards.`;
}

/**
 * The bot issues the reward code for a quest completion and sends it to the
 * chat, so the account can redeem it on the site or right here.
 */
async function issueQuestReward(
  chatId: number | string,
  userId: string,
  questId: string
): Promise<void> {
  const result = await completeQuest(userId, questId);
  if (!result.ok || !result.code) {
    await sendTelegramMessage(chatId, `⚠️ ${result.reason || 'Could not complete that quest.'}`);
    return;
  }
  const quest = QUESTS.find((q) => q.id === questId);
  await sendTelegramMessage(
    chatId,
    `✅ Quest complete: ${quest?.name || questId}\n\n🎁 Your reward code: \`${result.code.code}\`\n Worth +${result.code.tokens.toLocaleString('en-US')} tokens.\n\nRedeem it on ${BASE_SITE_URL}/dashboard/rewards or send /code ${result.code.code} here.`,
    {
      inline_keyboard: [
        [{ text: '🚀 Redeem on Aether', url: `${BASE_SITE_URL}/dashboard/rewards` }],
      ],
    }
  );
}

export async function POST(req: NextRequest) {
  const expectedSecret = getWebhookSecret();
  if (!expectedSecret || !getBotToken()) {
    return NextResponse.json({ error: 'Telegram webhook is not configured.' }, { status: 503 });
  }

  const providedSecret = req.headers.get('x-telegram-bot-api-secret-token');
  if (!verifyWebhookSecret(providedSecret, expectedSecret)) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const ip = getClientIp(req as unknown as Parameters<typeof getClientIp>[0]);
  const limit = checkRateLimit(`telegram-webhook:${ip}`, 120, 60_000);
  if (!limit.allowed) {
    return NextResponse.json({ error: 'Too many requests' }, { status: 429 });
  }

  try {
    const raw: unknown = await req.json();
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
      return NextResponse.json({ ok: true });
    }
    const update = raw as {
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

    // Require direct/private chat match or link check on fromId.
    const linkedUserId = await userIdForTelegramChat(String(fromId));

    // /code AETHR-XXXXXX — redeem a quest reward code in chat.
    const codeRedeem = rawText.match(/^\/(?:code|redeem)\s+(AETHR-[A-Z2-9]{6})$/i);
    if (codeRedeem && linkedUserId) {
      const result = await redeemCode(linkedUserId, codeRedeem[1]);
      await sendTelegramMessage(chatId, result.message);
      return NextResponse.json({ ok: true });
    }
    if (codeRedeem && !linkedUserId) {
      await sendTelegramMessage(
        chatId,
        `Link your account first: send your TG-XXXXXX code from ${BASE_SITE_URL}/dashboard/wallet.`
      );
      return NextResponse.json({ ok: true });
    }

    // A raw AETHR- code in chat is also a redemption.
    const rawCode = rawText.match(/^AETHR-[A-Z2-9]{6}$/i);
    if (rawCode && linkedUserId) {
      const result = await redeemCode(linkedUserId, rawCode[0]);
      await sendTelegramMessage(chatId, result.message);
      return NextResponse.json({ ok: true });
    }

    // TG-XXXXXX codes are the wallet verification flow.
    const codeMatch = rawText.match(/TG-[A-F0-9]{6}/i);
    if (codeMatch) {
      const code = codeMatch[0].toUpperCase();
      const joined = await isMemberOfChannel(fromId);

      if (!joined) {
        await sendTelegramMessage(
          chatId,
          `📢 Almost there! Please join our official developer channel ${getChannelId()} first, then send \`${code}\` again to claim your +50,000,000 bonus tokens.`,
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

      if (result.ok && result.userId) {
        await issueQuestReward(chatId, result.userId, 'join_channel');
      }

      await sendTelegramMessage(chatId, result.message, {
        inline_keyboard: [
          [{ text: '🚀 Open Aether dashboard', url: `${BASE_SITE_URL}/dashboard/wallet` }],
          [{ text: '📢 @AetherGateway Channel', url: 'https://t.me/AetherGateway' }],
        ],
      });
      return NextResponse.json({ ok: true });
    }

    // /quests — what is available to this account.
    if (/^\/(quests?|tasks?)\b/i.test(rawText)) {
      await sendTelegramMessage(chatId, questListText(Boolean(linkedUserId)));
      return NextResponse.json({ ok: true });
    }

    // /daily — the daily check-in quest.
    if (/^\/daily\b/i.test(rawText)) {
      if (!linkedUserId) {
        await sendTelegramMessage(
          chatId,
          `Link your account first: send your TG-XXXXXX code from ${BASE_SITE_URL}/dashboard/wallet.`
        );
        return NextResponse.json({ ok: true });
      }
      await issueQuestReward(chatId, linkedUserId, 'daily_checkin');
      return NextResponse.json({ ok: true });
    }

    if (/^\/(start|help|channel)/i.test(rawText)) {
      await sendTelegramMessage(
        chatId,
        `⚡ Welcome to Aether AI Gateway (@Aether_AI_Gateway_Bot)!\n\n🎯 Complete quests, earn token codes:\n1️⃣ Join our channel: https://t.me/AetherGateway\n2️⃣ Get your verification code: ${BASE_SITE_URL}/dashboard/wallet\n3️⃣ Send it here to link your account (+50M tokens) and unlock quests\n\nThen use:\n• /quests: see available quests\n• /daily: daily check-in (+1M tokens)\n• /code AETHR-XXXXXX: redeem a reward code`,
        {
          inline_keyboard: [
            [{ text: '📢 Join @AetherGateway', url: 'https://t.me/AetherGateway' }],
            [{ text: '🔑 Get My Verification Code', url: `${BASE_SITE_URL}/dashboard/wallet` }],
          ],
        }
      );
      return NextResponse.json({ ok: true });
    }

    await sendTelegramMessage(
      chatId,
      `Send your TG-XXXXXX verification code to link your account (from ${BASE_SITE_URL}/dashboard/wallet), then try /quests and /daily to earn token codes.`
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
    channel: getChannelId(),
    status: getBotToken() && getWebhookSecret() ? 'webhook_ready' : 'unconfigured',
  });
}
