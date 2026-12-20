import { describe, it, expect } from 'vitest';
import { DEFAULT_INSTALLED_PLUGINS } from '@/types/plugin-manifest';
import { validatePluginManifest } from './validate-manifest';

describe('validatePluginManifest (#8575)', () => {
  it('accepts valid default plugin manifests', () => {
    for (const plugin of DEFAULT_INSTALLED_PLUGINS) {
      expect(validatePluginManifest(plugin.manifest)).toEqual({ valid: true, errors: [] });
    }
  });

  it('rejects invalid semver versions', () => {
    const res = validatePluginManifest({
      ...DEFAULT_INSTALLED_PLUGINS[0].manifest,
      version: 'v1.2',
    });
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('semver'))).toBe(true);
  });

  it('rejects unknown permission scopes', () => {
    const res = validatePluginManifest({
      ...DEFAULT_INSTALLED_PLUGINS[0].manifest,
      permissions: ['network', 'root-shell'],
    });
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => e.includes('Unknown permission scope: root-shell'))).toBe(true);
  });
});
