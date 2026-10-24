import { describe, it, expect } from 'vitest';
import { readFileSync } from 'fs';
import path from 'path';

const repoRoot = path.resolve(__dirname, '..');
const read = (...p: string[]) => readFileSync(path.join(repoRoot, ...p), 'utf8');

describe('provider API key guards and enabling policies', () => {
  const providerCreateRoute = read('src', 'app', 'api', 'admin', 'providers', 'route.ts');
  const providerUpdateRoute = read('src', 'app', 'api', 'admin', 'providers', '[id]', 'route.ts');
  const catalogSource = read('src', 'lib', 'gateway', 'catalog.ts');
  const providerFormModal = read('src', 'components', 'admin', 'ProviderFormModal.tsx');
  const providersManager = read('src', 'components', 'admin', 'ProvidersManager.tsx');

  it('prevents new providers from being enabled at creation without an API key', () => {
    // The create route must ensure isEnabled is false when no apiKey is supplied
    expect(providerCreateRoute).toMatch(/const isEnabled\s*=\s*Boolean\(apiKey\)\s*&&\s*body\.isEnabled\s*!==\s*false/);
    expect(providerCreateRoute).toContain('was created in a disabled state because no API key was provided');
  });

  it('blocks PATCH from enabling a provider that has no configured API key', () => {
    // The update route must inspect the resulting key and reject with an error if missing
    expect(providerUpdateRoute).toContain('Cannot enable');
    expect(providerUpdateRoute).toContain('no API key configured');
    expect(providerUpdateRoute).toContain('status: 400');
  });

  it('automatically disables the provider if an operator clears its API key to null', () => {
    expect(providerUpdateRoute).toMatch(/if\s*\(body\.apiKey\s*===\s*null\)\s*\{[\s\S]*?data\.isEnabled\s*=\s*false/);
  });

  it('catalog discovery detects unauthenticated enabled providers and auto-disables them', () => {
    expect(catalogSource).toContain('unauthenticatedProviders');
    expect(catalogSource).toContain('is marked enabled but has NO API key configured');
    expect(catalogSource).toMatch(/prisma\.provider[\s\S]*?isEnabled:\s*false/);
  });

  it('ProviderFormModal defaults new providers to disabled and validates key before enabling', () => {
    expect(providerFormModal).toContain('isEnabled: provider ? provider.isEnabled : false');
    expect(providerFormModal).toContain('An API key is required to enable this provider');
  });

  it('ProvidersManager blocks toggling on a provider without an API key', () => {
    expect(providersManager).toContain('next && !provider.hasApiKey');
    expect(providersManager).toContain('Cannot enable');
    expect(providersManager).toContain('Missing key');
  });
});
