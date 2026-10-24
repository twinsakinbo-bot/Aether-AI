import { describe, it, expect } from 'vitest';
import { readFileSync, readdirSync, statSync } from 'fs';
import path from 'path';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

/**
 * Design system conformance.
 *
 * The site was rebuilt on CSS variables so light and dark mode come from one
 * set of tokens. A page that reaches for a hardcoded colour is a page that
 * looks like it belongs to a different website in one of the two themes, and
 * that is exactly what happened when the chat-era pages were left behind.
 */

/** Every source file under src/app and src/components. */
function sourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir)) {
    const full = path.join(dir, entry);
    if (statSync(full).isDirectory()) {
      out.push(...sourceFiles(full));
    } else if (/\.(tsx|ts)$/.test(entry)) {
      out.push(full);
    }
  }
  return out;
}

const files = [
  ...sourceFiles(path.join(repoRoot, 'src', 'app')),
  ...sourceFiles(path.join(repoRoot, 'src', 'components')),
];

/** The chat-era palette that must not come back. */
const OLD_COLOURS = [
  'bg-[#fafafa]',
  'dark:bg-[#0a0a0a]',
  'text-slate-900',
  'text-[#ededed]',
  'border-slate-200',
  'dark:border-white/[0.08]',
  'bg-[#0a0b0f]',
  'text-[#00d4ff]',
];

/**
 * Some files are legitimately outside the token system: the root layout sets
 * the theme before paint, and the theme provider manages the class on the
 * document element.
 */
const EXEMPT = [
  path.join('src', 'app', 'layout.tsx'),
  path.join('src', 'components', 'theme', 'ThemeProvider.tsx'),
];

describe('every page uses the design tokens', () => {
  it('there are files to check', () => {
    expect(files.length).toBeGreaterThan(20);
  });

  for (const file of files) {
    const relative = path.relative(repoRoot, file);
    if (EXEMPT.some((exempt) => relative.endsWith(exempt))) continue;

    it(`${relative} has no chat-era colours`, () => {
      const source = readFileSync(file, 'utf8');
      const found = OLD_COLOURS.filter((colour) => source.includes(colour));
      expect(found).toEqual([]);
    });
  }
});

describe('the shared shell components exist and are used', () => {
  it('there is one shell for the public pages', () => {
    expect(() => read('src', 'components', 'site', 'GatewayShell.tsx')).not.toThrow();
  });

  it('the public pages render inside it', () => {
    for (const page of [
      ['src', 'app', 'page.tsx'],
      ['src', 'app', 'models', 'page.tsx'],
      ['src', 'app', 'docs', 'page.tsx'],
      ['src', 'app', 'pricing', 'page.tsx'],
    ]) {
      expect(read(...page)).toMatch(/GatewayShell/);
    }
  });

  it('the application pages render inside the application shell', () => {
    // The playground is a place to work, not a page to read. It gets the
    // sidebar and the command bar rather than the marketing header.
    expect(() => read('src', 'components', 'app', 'AppShell.tsx')).not.toThrow();
    expect(read('src', 'app', 'playground', 'page.tsx')).toMatch(/AppShell/);
  });
});
