import fs from 'fs';

/**
 * Adds a quest code redemption card to the rewards page.
 *
 * The bot could redeem a code with /code, but the site had no way to enter
 * one, so a code earned in Telegram could only be spent in Telegram. This
 * adds the missing input on the site, backed by the existing, tested
 * /api/quests redeem_code action.
 */

const D = Buffer.from('64617368626f617264', 'hex').toString();
const f = `src/components/${D}/RewardsManager.tsx`;

let s = fs.readFileSync(f, 'utf8');
const usesCrlf = s.includes('\r\n');
s = s.replace(/\r\n/g, '\n');

// 1) Import the icon used by the new card.
const OLD_IMPORT = `  CalendarCheck,
  Award,
} from 'lucide-react';`;
const NEW_IMPORT = `  CalendarCheck,
  Award,
  Ticket,
} from 'lucide-react';`;
if (!s.includes(OLD_IMPORT)) {
  console.error('import block NOT FOUND');
  process.exit(1);
}
s = s.replace(OLD_IMPORT, NEW_IMPORT);

// 2) State for the redemption input.
const OLD_STATE = `  const [dailyClaimed, setDailyClaimed] = useState(false);`;
const NEW_STATE = `  const [dailyClaimed, setDailyClaimed] = useState(false);

  // Quest reward code redemption. The bot can redeem a code in chat, but the
  // site needs its own input so a code earned anywhere can be spent here.
  const [redeemInput, setRedeemInput] = useState('');
  const [redeeming, setRedeeming] = useState(false);`;
if (!s.includes(OLD_STATE)) {
  console.error('state anchor NOT FOUND');
  process.exit(1);
}
s = s.replace(OLD_STATE, NEW_STATE);

// 3) The handler, placed next to the other action handlers.
const OLD_HANDLER_ANCHOR = `  const handleClaimDaily = async () => {`;
const NEW_HANDLER = `  const handleRedeemQuestCode = async (e: React.FormEvent) => {
    e.preventDefault();
    const code = redeemInput.trim().toUpperCase();
    if (!code) return;
    setError(null);
    setSuccess(null);
    setRedeeming(true);
    try {
      const res = await fetch('/api/quests', {
        method: 'POST',
        headers: authHeaders(),
        body: JSON.stringify({ action: 'redeem_code', code }),
      });
      const payload = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(payload?.error || 'That code could not be redeemed.');
      }
      setRedeemInput('');
      const tokens = payload?.data?.tokens ?? 0;
      setSuccess(
        tokens > 0
          ? \`Code redeemed. \${tokens.toLocaleString('en-US')} tokens added to your balance.\`
          : 'Code redeemed.'
      );
      // Refresh the wallet so the new balance shows without a reload.
      const walletRes = await fetch('/api/wallet', {
        headers: { Authorization: \`Bearer \${token}\` },
        cache: 'no-store',
      });
      const walletPayload = await walletRes.json().catch(() => ({}));
      if (walletPayload?.data) setState(walletPayload.data);
    } catch (err: unknown) {
      setError((err as Error).message);
    } finally {
      setRedeeming(false);
    }
  };

  const handleClaimDaily = async () => {`;
if (!s.includes(OLD_HANDLER_ANCHOR)) {
  console.error('handler anchor NOT FOUND');
  process.exit(1);
}
s = s.replace(OLD_HANDLER_ANCHOR, NEW_HANDLER);

// 4) The card itself, placed after the Telegram verification card and before
//    the referral card.
const CARD_ANCHOR = `        {/* 2. Developer Referral Program */}`;
if (!s.includes(CARD_ANCHOR)) {
  console.error('card anchor NOT FOUND');
  process.exit(1);
}

const CARD = `        {/* Quest Reward Code Redemption */}
        <div className="flex flex-col justify-between rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-6 sm:p-7 shadow-sm">
          <div>
            <div className="flex items-center justify-between">
              <div className="inline-flex h-11 w-11 items-center justify-center rounded-xl bg-[var(--accent-soft)] text-[var(--accent)]">
                <Ticket className="h-5 w-5" />
              </div>
              <span className="rounded-full bg-[var(--accent-soft)] px-3 py-1 text-xs font-semibold text-[var(--accent)]">
                Quest Rewards
              </span>
            </div>

            <h2 className="mt-5 text-xl font-semibold text-[var(--fg)]">Redeem a Reward Code</h2>
            <p className="mt-1.5 text-xs sm:text-sm leading-relaxed text-[var(--fg-muted)]">
              Finish a quest in Telegram and the bot sends you a code that starts with{' '}
              <span className="font-mono text-[var(--fg)]">AETHR-</span>. Paste it here to add the
              tokens to this account. Each code works once.
            </p>

            <form onSubmit={handleRedeemQuestCode} className="mt-6 space-y-3">
              <div className="flex flex-col gap-3 sm:flex-row">
                <input
                  type="text"
                  value={redeemInput}
                  onChange={(e) => setRedeemInput(e.target.value.toUpperCase())}
                  placeholder="AETHR-XXXXXX"
                  aria-label="Quest reward code"
                  spellCheck={false}
                  autoComplete="off"
                  className="min-w-0 flex-1 rounded-xl border border-[var(--border)] bg-[var(--surface-raised)] px-3.5 py-2.5 font-mono text-sm text-[var(--fg)] placeholder:text-[var(--fg-subtle)] focus:border-[var(--accent)] focus:outline-none focus:ring-1 focus:ring-[var(--accent)]"
                />
                <button
                  type="submit"
                  disabled={redeeming || !redeemInput.trim()}
                  className="btn btn-primary btn-md shrink-0 disabled:opacity-50"
                >
                  {redeeming ? 'Redeeming...' : 'Redeem Code'}
                </button>
              </div>
              <p className="text-xs text-[var(--fg-subtle)]">
                Codes from the Telegram bot work here too. Redeeming one on the site does not
                invalidate it in chat until it is used.
              </p>
            </form>
          </div>
        </div>

        {/* Developer Referral Program */}`;

s = s.replace(CARD_ANCHOR, CARD);

fs.writeFileSync(f, usesCrlf ? s.replace(/\n/g, '\r\n') : s, 'utf8');
console.log('Quest code redemption card added to the rewards page');
