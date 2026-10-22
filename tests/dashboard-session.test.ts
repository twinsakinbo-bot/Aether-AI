import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * The dashboard session.
 *
 * The auth client emits an `INITIAL_SESSION` event the moment it is
 * subscribed, and that event carries a null session until local storage has
 * been read. Treating that null as "signed out" bounced a signed-in user
 * straight back to the login page, so the state has to stay loading until the
 * first read has actually resolved.
 */

const provider = read('src', 'components', 'dashboard', 'DashboardSessionProvider.tsx');

describe('the session provider', () => {
  it('starts in the loading state, never as a usable session', () => {
    expect(provider).toMatch(/useState<DashboardSession>\(\{ status: 'loading' \}\)/);
  });

  it('does not treat a null session as signed out before the first read', () => {
    // The apply helper must return without changing the state when there is
    // no token. The first getSession() call is what decides.
    expect(provider).toMatch(/const apply =[\s\S]*?if \(!token\) return;/);
  });

  it('decides the signed-out state from the first getSession', () => {
    expect(provider).toMatch(/getSession\(\)[\s\S]*?setSession\(\{ status: 'signed-out' \}\)/);
  });

  it('only signs out on an explicit SIGNED_OUT event', () => {
    expect(provider).toMatch(/event === 'SIGNED_OUT'/);
  });

  it('refreshes a stale token before calling the session bad', () => {
    // An access token that has simply expired is the common case, and the
    // auth client refreshes it on a timer rather than on demand. Signing the
    // user out on a stale token logs them out of a session that was fine.
    expect(provider).toMatch(/refreshSession/);
  });

  it('never holds a hardcoded token', () => {
    expect(provider).not.toMatch(/mock-token/);
    expect(provider).not.toMatch(/token:\s*'mock/);
  });
});

describe('the sign-in page', () => {
  const login = read('src', 'app', 'login', 'page.tsx');

  it('navigates with a full load after signing in', () => {
    // A soft navigation can mount the dashboard before the auth client has
    // finished writing the new session to storage.
    expect(login).toMatch(/window\.location\.assign\(nextPath\)/);
  });

  it('does not use a client-side push to leave the sign-in page', () => {
    expect(login).not.toMatch(/router\.push\(nextPath\)/);
  });

  it('says plainly when Google sign-in is not available', () => {
    // The Google provider is switched off on some projects, and the raw
    // failure tells the user nothing.
    expect(login).toMatch(/provider is not enabled/);
  });

  it('says the confirmation link has to be opened', () => {
    // Email confirmation is required on this project, so a new account has no
    // session until the link is opened.
    expect(login).toMatch(/confirmation link/i);
  });
});
