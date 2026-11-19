import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * Navigation.
 *
 * The site header is for people who have not signed in. The dashboard has
 * its own sidebar, and the playground lives there rather than in the header,
 * because the playground only makes sense to somebody who already has an
 * account and a key.
 */

const header = read('src', 'components', 'site', 'SiteHeader.tsx');

describe('the site header', () => {
  it('does not carry the playground', () => {
    // The playground needs an account, so it belongs in the dashboard.
    const navBlock = header.slice(
      header.indexOf('const NAV'),
      header.indexOf('];', header.indexOf('const NAV'))
    );
    expect(navBlock).not.toContain('/playground');
  });

  it('carries the pages a visitor needs', () => {
    const navBlock = header.slice(
      header.indexOf('const NAV'),
      header.indexOf('];', header.indexOf('const NAV'))
    );
    expect(navBlock).toContain('/models');
    expect(navBlock).toContain('/docs');
    expect(navBlock).toContain('/pricing');
  });

  it('links a signed-in visitor to their keys', () => {
    expect(header).toContain('/dashboard/api-keys');
  });
});

describe('the application sidebar', () => {
  const sidebar = read('src', 'components', 'app', 'AppSidebar.tsx');

  it('carries the playground', () => {
    expect(sidebar).toContain('/playground');
  });

  it('carries the account pages', () => {
    expect(sidebar).toContain('/dashboard/api-keys');
    expect(sidebar).toContain('/dashboard/usage');
  });

  it('carries the pages a developer needs while building', () => {
    expect(sidebar).toContain('/models');
    expect(sidebar).toContain('/docs');
  });

  it('shows the admin link only to an admin', () => {
    // The role is read from the server, so a non-admin never sees the link.
    expect(sidebar).toMatch(/account\?\.isAdmin/);
  });

  it('can be folded away, and remembers that choice', () => {
    // A sidebar that resets on every navigation is one nobody folds.
    expect(sidebar).toMatch(/localStorage/);
    expect(sidebar).toMatch(/collapsed/);
  });

  it('is used by the dashboard layout and the playground', () => {
    expect(read('src', 'app', 'dashboard', 'layout.tsx')).toContain('AppShell');
    expect(read('src', 'app', 'playground', 'page.tsx')).toContain('AppShell');
  });
});

describe('the account endpoint the sidebar reads', () => {
  const me = read('src', 'app', 'api', 'me', 'route.ts');

  it('derives the identity from the request', () => {
    expect(me).toMatch(/resolveSession\(req\)/);
  });

  it('never trusts a user id from the body', () => {
    expect(me).not.toMatch(/req\.json/);
  });
});

describe('chat and playground distinction', () => {
  const chatPage = read('src', 'app', 'chat', 'page.tsx');
  const client = read('src', 'components', 'gateway', 'PlaygroundClient.tsx');

  it('mounts /chat with the AppShell and focused chat mode', () => {
    expect(chatPage).toMatch(/AppShell/);
    expect(chatPage).toMatch(/mode="chat"/);
  });

  it('distinguishes chat mode from API studio tabs and endpoints', () => {
    expect(client).toMatch(/isChatMode\s*=\s*mode\s*===\s*'chat'/);
    expect(client).toMatch(/\{!isChatMode\s*&&/);
    expect(client).toMatch(/href="\/playground"/);
  });

  it('mounts /code with AppShell and exposes it in AppSidebar', () => {
    const sidebar = read('src', 'components', 'app', 'AppSidebar.tsx');
    const codePage = read('src', 'app', 'code', 'page.tsx');
    expect(sidebar).toContain('/code');
    expect(codePage).toContain('AppShell');
    expect(codePage).toContain('CodingWorkspace');
  });
});

describe('admin navigation responsiveness', () => {
  it('wraps navigation items on small screens instead of forcing horizontal scroll', () => {
    const adminNav = read('src', 'components', 'admin', 'AdminNav.tsx');
    expect(adminNav).toMatch(/flex-wrap/);
  });
});
