'use client';

import { useEffect } from 'react';
import { getSupabase, isSupabaseConfigured } from '@/lib/supabase/client';
import { saveUserProfile } from '@/lib/auth/user-context';
import { SITE_URL } from '@/lib/config/site';

const CANONICAL_PROD_ORIGIN = SITE_URL;
const CANONICAL_HOST = (() => {
  try {
    return new URL(SITE_URL).hostname;
  } catch {
    return 'obasi-ai.vercel.app';
  }
})();

export function BuildGuard() {
  useEffect(() => {
    // 1. Handle OAuth callback hash (#access_token=...) or PKCE (?code=...)
    // When Supabase finishes Google or GitHub OAuth, it redirects to its
    // configured Site URL (e.g. a preview domain or root `/`). Forward the
    // token hash to the canonical production `/dashboard` and persist the user.
    const hash = window.location.hash || '';
    const search = window.location.search || '';
    const hasOAuthHash = hash.includes('access_token=');
    const hasOAuthCode = /[?&]code=/.test(search);

    if (hasOAuthHash || hasOAuthCode) {
      const host = window.location.hostname;
      const isLocal = host === 'localhost' || host === '127.0.0.1';
      const isCanonicalProd = host === CANONICAL_HOST || host === 'obasi-ai.vercel.app';

      if (!isLocal && !isCanonicalProd) {
        window.location.replace(`${CANONICAL_PROD_ORIGIN}/dashboard${search}${hash}`);
        return;
      }

      if (isSupabaseConfigured) {
        const client = getSupabase();
        if (client) {
          client.auth.getSession().then(async ({ data }) => {
            const session = data.session;
            if (!session?.access_token) return;
            const u = session.user;
            const meta = (u?.user_metadata || {}) as Record<string, unknown>;
            const name =
              (typeof meta.full_name === 'string' && meta.full_name) ||
              (typeof meta.name === 'string' && meta.name) ||
              (typeof meta.user_name === 'string' && meta.user_name) ||
              (u?.email ? u.email.split('@')[0] : 'Aether User');

            saveUserProfile({
              id: u?.id,
              name,
              email: u?.email,
              isGuest: false,
            });

            try {
              await fetch('/api/auth/sync', {
                method: 'POST',
                headers: {
                  'Content-Type': 'application/json',
                  Authorization: `Bearer ${session.access_token}`,
                },
                body: JSON.stringify({ email: u?.email ?? null, name }),
              });
            } catch {
              // Non-fatal
            }

            if (window.location.pathname === '/' || window.location.pathname === '/login') {
              window.location.replace('/dashboard');
            }
          });
        }
      }
    }

    const buildId = process.env.NEXT_PUBLIC_BUILD_ID;
    if (!buildId) return;

    const key = 'aether_build_id';
    let seen: string | null = null;

    try {
      seen = window.localStorage.getItem(key);
    } catch {
      // Storage can be unavailable in a private window. Nothing to do then.
      return;
    }

    if (seen === buildId) return;

    try {
      window.localStorage.setItem(key, buildId);
    } catch {
      // Without storage there is no way to tell a first load from a stale
      // one, so the page is left alone rather than reloaded forever.
      return;
    }

    // A tab that has never recorded a build id is a first visit, not a stale
    // one, so it is left alone.
    if (seen === null) return;

    window.location.reload();
  }, []);

  return null;
}
