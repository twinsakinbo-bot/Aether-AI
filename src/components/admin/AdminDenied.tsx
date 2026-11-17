'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ShieldAlert } from 'lucide-react';
import { signOut } from '@/lib/supabase/client';
import { forgetAdminToken } from './AdminSessionSync';
import { buttonGhostClass, buttonPrimaryClass } from './ui';

/**
 * Shown when a signed-in account is not an admin.
 *
 * The server already checked the account against the `ADMIN` role and the
 * `ADMIN_EMAILS` allowlist. This screen tells the operator what failed and
 * gives them a way to sign in with a different account.
 */
export function AdminDenied({ email }: { email: string | null }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);

  const handleSignOut = async () => {
    setBusy(true);
    try {
      await signOut();
    } catch {
      // The cookie is cleared either way.
    }
    forgetAdminToken();
    router.refresh();
  };

  return (
    <div className="min-h-screen flex items-center justify-center px-5 py-16">
      <div
        className="w-full max-w-md rounded-2xl border p-6 sm:p-8"
        style={{ background: 'var(--bg-surface)', borderColor: 'var(--border-color)' }}
      >
        <span
          className="inline-flex items-center justify-center w-10 h-10 rounded-xl mb-4"
          style={{ background: 'var(--accent-subtle)', color: 'var(--accent)' }}
        >
          <ShieldAlert className="w-5 h-5" strokeWidth={1.5} aria-hidden="true" />
        </span>
        <h1 className="font-display text-xl font-medium tracking-[-0.015em] mb-2">
          Admin access required
        </h1>
        <p className="text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          {email
            ? `${email} is signed in, but this account is not an admin.`
            : 'This account is signed in, but it is not an admin.'}{' '}
          Admins are set with the <code className="font-mono text-xs">ADMIN</code> role on the
          user row or through the <code className="font-mono text-xs">ADMIN_EMAILS</code> list.
        </p>

        <div className="flex flex-wrap gap-2 mt-6">
          <button
            type="button"
            onClick={handleSignOut}
            disabled={busy}
            className={buttonPrimaryClass}
            style={{ background: 'var(--accent)', color: 'var(--accent-contrast)' }}
          >
            {busy ? 'Signing out' : 'Sign out'}
          </button>
          <Link href="/login?next=/admin" className={buttonGhostClass}>
            Sign in as another account
          </Link>
          <Link href="/" className={buttonGhostClass}>
            Back to site
          </Link>
        </div>
      </div>
    </div>
  );
}
