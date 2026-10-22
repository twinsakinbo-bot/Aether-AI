'use client';

import { useEffect } from 'react';

/**
 * Reloads the page when the deployment it was loaded from is no longer the
 * current one.
 *
 * A tab that has been open across a deploy keeps running the JavaScript it
 * was loaded with. That matters more than it sounds: the session code in an
 * old build can sign the user out of a session a fresh build created, because
 * signing in replaces the refresh token and the old tab still holds the
 * invalidated one. The symptom is signing in appearing to sign you out, and
 * it cannot be fixed from the server while the old code is running.
 *
 * Reloading is the fix. The build id is baked into the bundle at build time,
 * so a tab that was loaded from an older deployment notices the difference
 * and reloads itself.
 *
 * The reload happens at most once per build. A tab that is already on the
 * current build does nothing, and a tab that has reloaded is not asked to
 * reload again, so this cannot become a loop.
 */
export function BuildGuard() {
  useEffect(() => {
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
