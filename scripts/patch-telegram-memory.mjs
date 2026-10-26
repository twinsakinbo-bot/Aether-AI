import fs from 'fs';

const f = 'src/lib/gateway/wallet.ts';
let s = fs.readFileSync(f, 'utf8');

// The file is CRLF. Work in LF internally, then write back in whatever the
// file already used so the diff stays clean.
const usesCrlf = s.includes('\r\n');
s = s.replace(/\r\n/g, '\n');

// 1) alreadyVerified branch: remember the chat id so the bot can find the
//    account for quests later, without granting the bonus a second time.
const OLD1 = [
  '  if (matchedUser.telegramVerifiedAt) {',
  '    return {',
  '      ok: true,',
  '      alreadyVerified: true,',
  '      message: `✅ Your Aether account is already verified (${matchedUser.telegramUsername || \'Telegram linked\'}) and your +50,000,000 bonus tokens are active!`,',
  '    };',
  '  }',
].join('\n');

const NEW1 = [
  '  if (matchedUser.telegramVerifiedAt) {',
  '    // Already verified, but the bot still needs to remember which chat this',
  '    // account lives in, otherwise it cannot find the account to issue quest',
  '    // rewards later. Record the chat id without granting the bonus twice.',
  '    try {',
  '      await linkTelegramChat(matchedUser.id, String(input.telegramUserId));',
  '    } catch {',
  '      // The chat may already belong to another account; the verification',
  '      // itself still stands.',
  '    }',
  '    return {',
  '      ok: true,',
  '      alreadyVerified: true,',
  '      message: `✅ Your Aether account is already verified (${matchedUser.telegramUsername || \'Telegram linked\'}) and your +50,000,000 bonus tokens are active!`,',
  '    };',
  '  }',
].join('\n');

if (!s.includes(OLD1)) {
  console.error('OLD1 (alreadyVerified branch) NOT FOUND');
  process.exit(1);
}
s = s.replace(OLD1, NEW1);

// 2) handleTaken: return a friendly result instead of throwing into the
//    webhook and crashing the request.
const OLD2 = [
  '  if (handleTaken) {',
  "    throw new Error('This Telegram username has already been linked to another account.');",
  '  }',
].join('\n');

const NEW2 = [
  '  if (handleTaken) {',
  '    return {',
  '      ok: false,',
  '      message:',
  "        'That Telegram account is already linked to a different Aether account. One Telegram can be linked to one account.',",
  '    };',
  '  }',
].join('\n');

if (!s.includes(OLD2)) {
  console.error('OLD2 (handleTaken) NOT FOUND');
  process.exit(1);
}
s = s.replace(OLD2, NEW2);

fs.writeFileSync(f, usesCrlf ? s.replace(/\n/g, '\r\n') : s, 'utf8');
console.log('wallet.ts patched: remember-chat + no-throw');
