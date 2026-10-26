import fs from 'fs';

const f = 'src/lib/gateway/wallet.ts';
let s = fs.readFileSync(f, 'utf8');
const usesCrlf = s.includes('\r\n');
s = s.replace(/\r\n/g, '\n');

// This branch lives in verifyTelegramReward, which returns a WalletState and
// is called from the wallet API route. That route catches thrown errors and
// turns them into a 400 with the message, so throwing is the right shape
// here. The bot path is a different function and no longer throws.
const OLD = [
  '  if (handleTaken) {',
  '    return {',
  '      ok: false,',
  '      message:',
  "        'That Telegram account is already linked to a different Aether account. One Telegram can be linked to one account.',",
  '    };',
  '  }',
].join('\n');

const NEW = [
  '  if (handleTaken) {',
  '    throw new Error(',
  "      'That Telegram account is already linked to a different Aether account. One Telegram can be linked to one account.'",
  '    );',
  '  }',
].join('\n');

if (!s.includes(OLD)) {
  console.error('handleTaken branch NOT FOUND');
  process.exit(1);
}
s = s.replace(OLD, NEW);

fs.writeFileSync(f, usesCrlf ? s.replace(/\n/g, '\r\n') : s, 'utf8');
console.log('handleTaken restored to throw (wallet route catches it)');
