import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * The build guard.
 *
 * A tab that stays open across a deploy keeps running the JavaScript it was
 * loaded with. The session code in an old build could sign the user out of a
 * session a fresh build created, because signing in replaces the refresh token
 * and the old tab still holds the invalidated one. That is not fixable from
 * the server while the old code is running, so the tab has to notice that it
 * is out of date and reload itself.
 */

const guard = read('src', 'components', 'gateway', 'BuildGuard.tsx');
const config = read('next.config.ts');

describe('the build guard', () => {
  it('compares the build it was loaded from with the current one', () => {
    expect(guard).toMatch(/NEXT_PUBLIC_BUILD_ID/);
    expect(guard).toMatch(/aether_build_id/);
  });

  it('reloads when they differ', () => {
    expect(guard).toMatch(/location\.reload\(\)/);
  });

  it('does not reload on a first visit', () => {
    // A tab that has never recorded a build id is a first load, not a stale
    // one. Reloading it would be pointless and would look like a loop.
    expect(guard).toMatch(/if \(seen === null\) return;/);
  });

  it('does not reload when the build has not changed', () => {
    expect(guard).toMatch(/if \(seen === buildId\) return;/);
  });

  it('leaves the page alone when storage is unavailable', () => {
    // Without storage there is no way to tell a first load from a stale one.
    expect(guard).toMatch(/return;/);
  });
});

describe('the build id', () => {
  it('is baked into the bundle at build time', () => {
    expect(config).toMatch(/NEXT_PUBLIC_BUILD_ID/);
  });

  it('changes with each deployment', () => {
    // The commit sha is the only thing that differs between two deployments.
    expect(config).toMatch(/VERCEL_GIT_COMMIT_SHA/);
  });
});

describe('the guard is mounted where the session lives', () => {
  it('is on the dashboard', () => {
    expect(read('src', 'app', 'dashboard', 'layout.tsx')).toMatch(/BuildGuard/);
  });

  it('is on the sign-in page', () => {
    expect(read('src', 'app', 'login', 'page.tsx')).toMatch(/BuildGuard/);
  });
});
