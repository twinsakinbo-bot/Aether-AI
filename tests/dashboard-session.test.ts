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

  it('never refreshes the token on its own', () => {
    // Signing in replaces the refresh token and invalidates the old one. A
    // tab that was open across the sign-in holds a refresh token that no
    // longer works, and refreshing with it fails. The auth client responds to
    // a failed refresh by signing the user out, which clears the session the
    // fresh sign-in had just written. That is how signing in appeared to
    // sign you out.
    const validate = provider.slice(provider.indexOf('const validate'));
    expect(validate).not.toMatch(/refreshSession/);
  });

  it('never signs the user out on its own', () => {
    const validate = provider.slice(provider.indexOf('const validate'));
    expect(validate).not.toMatch(/signOut/);
  });

  it('leaves the token lifecycle to the auth client', () => {
    // The auth client refreshes a token that has expired, and signs out when
    // a refresh genuinely fails.
    expect(provider).toMatch(/event === 'SIGNED_OUT'/);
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

describe('the allowance shown on the dashboard', () => {
  const overview = read('src', 'components', 'dashboard', 'OverviewPanel.tsx');
  const dashboard = read('src', 'components', 'dashboard', 'DashboardOverview.tsx');
  const source = overview + dashboard;

  it('tells an unknown allowance apart from a plan with no cap', () => {
    // A missing quota and a plan with no monthly cap were both null, so a
    // failed fetch reported an unlimited allowance. The free plan appeared
    // to have no limit.
    expect(source).toMatch(/undefined/);
    expect(source).toMatch(/'Unlimited'/);
  });

  it('does not default a missing quota to a null allowance', () => {
    expect(dashboard).toMatch(/quota \? quota\.remainingTokens : undefined/);
  });

  it('shows a dash when the allowance is not known', () => {
    expect(source).toMatch(/return '—'/);
  });
});
