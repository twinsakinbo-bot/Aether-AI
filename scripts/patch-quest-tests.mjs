import fs from 'fs';

/**
 * Updates the Telegram linking tests for the hardened rules.
 *
 * linkTelegramChat now reads the account's own row, because one Telegram
 * must map to one Aether account AND one Aether account must not be
 * re-pointed at a second Telegram without releasing the first. The old test
 * only stubbed the chat-owner lookup, so the new read returned undefined
 * and every link failed.
 */

const f = 'tests/quests.test.ts';
let s = fs.readFileSync(f, 'utf8');
const usesCrlf = s.includes('\r\n');
s = s.replace(/\r\n/g, '\n');

const OLD = `describe('linking a Telegram chat', () => {
  it('links a chat to the account', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.user.update.mockResolvedValue({});

    const result = await linkTelegramChat(USER, 'tg-123');
    expect(result.ok).toBe(true);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: USER },
        data: expect.objectContaining({ telegramChatId: 'tg-123' }),
      })
    );
  });

  it('refuses a chat that belongs to another account', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: OTHER_USER });

    const result = await linkTelegramChat(USER, 'tg-123');
    expect(result.ok).toBe(false);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });
});`;

const NEW = `describe('linking a Telegram chat', () => {
  it('links a chat to the account', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.user.findUnique.mockResolvedValue({
      telegramChatId: null,
      telegramVerifiedAt: null,
    });
    prismaMock.user.update.mockResolvedValue({});

    const result = await linkTelegramChat(USER, 'tg-123');
    expect(result.ok).toBe(true);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { id: USER },
        data: expect.objectContaining({ telegramChatId: 'tg-123' }),
      })
    );
  });

  it('refuses a chat that belongs to another account', async () => {
    prismaMock.user.findFirst.mockResolvedValue({ id: OTHER_USER });
    prismaMock.user.findUnique.mockResolvedValue({
      telegramChatId: null,
      telegramVerifiedAt: null,
    });

    const result = await linkTelegramChat(USER, 'tg-123');
    expect(result.ok).toBe(false);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('refuses when the account row cannot be read', async () => {
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.user.findUnique.mockResolvedValue(null);

    const result = await linkTelegramChat(USER, 'tg-123');
    expect(result.ok).toBe(false);
    expect(prismaMock.user.update).not.toHaveBeenCalled();
  });

  it('releases the old chat when the account links a second Telegram', async () => {
    // The account was already linked to tg-old. Linking tg-new must release
    // tg-old first, otherwise the old chat can still act for the account and
    // the two chats both look linked.
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.user.findUnique.mockResolvedValue({
      telegramChatId: 'tg-old',
      telegramVerifiedAt: new Date(),
    });
    prismaMock.user.update.mockResolvedValue({});

    const result = await linkTelegramChat(USER, 'tg-new');
    expect(result.ok).toBe(true);

    const updateCalls = prismaMock.user.update.mock.calls;
    expect(updateCalls[0][0]).toEqual(
      expect.objectContaining({
        where: { id: USER },
        data: expect.objectContaining({ telegramChatId: null }),
      })
    );
    expect(updateCalls[1][0]).toEqual(
      expect.objectContaining({
        where: { id: USER },
        data: expect.objectContaining({ telegramChatId: 'tg-new' }),
      })
    );
  });

  it('keeps the original verification timestamp when relinking', async () => {
    const verifiedAt = new Date('2024-01-01T00:00:00.000Z');
    prismaMock.user.findFirst.mockResolvedValue(null);
    prismaMock.user.findUnique.mockResolvedValue({
      telegramChatId: 'tg-same',
      telegramVerifiedAt: verifiedAt,
    });
    prismaMock.user.update.mockResolvedValue({});

    const result = await linkTelegramChat(USER, 'tg-same');
    expect(result.ok).toBe(true);
    expect(prismaMock.user.update).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ telegramVerifiedAt: verifiedAt }),
      })
    );
  });
});`;

if (!s.includes(OLD)) {
  console.error('linking test block NOT FOUND');
  process.exit(1);
}
s = s.replace(OLD, NEW);

fs.writeFileSync(f, usesCrlf ? s.replace(/\n/g, '\r\n') : s, 'utf8');
console.log('linking tests updated for the one-account-one-Telegram rules');
