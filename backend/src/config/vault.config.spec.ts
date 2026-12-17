import {
  createVaultConfig,
  defaultVaultConfig,
  mergeVaultConfig,
  resolveInitialJwtKey,
  resolveLocalEncryptionKey,
} from './vault.config';

describe('vault.config', () => {
  const originalKey = process.env.VAULT_LOCAL_ENCRYPTION_KEY;

  afterEach(() => {
    if (originalKey === undefined) {
      delete process.env.VAULT_LOCAL_ENCRYPTION_KEY;
    } else {
      process.env.VAULT_LOCAL_ENCRYPTION_KEY = originalKey;
    }
  });

  it('throws when VAULT_LOCAL_ENCRYPTION_KEY is missing instead of using a hardcoded fallback', () => {
    delete process.env.VAULT_LOCAL_ENCRYPTION_KEY;

    expect(() => resolveLocalEncryptionKey()).toThrow(
      /VAULT_LOCAL_ENCRYPTION_KEY must be configured/i,
    );
    expect(() => createVaultConfig({})).toThrow(
      /VAULT_LOCAL_ENCRYPTION_KEY must be configured/i,
    );
    expect(() => defaultVaultConfig.localEncryptionKey).toThrow(
      /VAULT_LOCAL_ENCRYPTION_KEY must be configured/i,
    );
  });

  it('throws when VAULT_LOCAL_ENCRYPTION_KEY is not 32 bytes', () => {
    expect(() => resolveLocalEncryptionKey('too-short-key')).toThrow(
      /exactly 32 bytes/i,
    );
    expect(() => resolveLocalEncryptionKey('x'.repeat(33))).toThrow(
      /exactly 32 bytes/i,
    );
  });

  it('accepts a valid 32-byte key from environment variables', () => {
    const validKey = 'a1b2c3d4e5f6g7h8i9j0k1l2m3n4o5p6';
    process.env.VAULT_LOCAL_ENCRYPTION_KEY = validKey;

    expect(resolveLocalEncryptionKey()).toBe(validKey);
    expect(createVaultConfig(process.env).localEncryptionKey).toBe(validKey);
    expect(defaultVaultConfig.localEncryptionKey).toBe(validKey);
  });

  it('resolveInitialJwtKey fails closed outside test mode and avoids hardcoded defaults', () => {
    const prevEnv = process.env.NODE_ENV;
    const prevSecret = process.env.JWT_SECRET;
    try {
      delete process.env.JWT_SECRET;
      process.env.NODE_ENV = 'production';
      expect(() => resolveInitialJwtKey('VaultService')).toThrow('JWT_SECRET');

      process.env.NODE_ENV = 'test';
      const keyA = resolveInitialJwtKey('VaultService');
      const keyB = resolveInitialJwtKey('VaultService');
      expect(keyA).toHaveLength(64);
      expect(keyA).not.toBe(keyB);
    } finally {
      process.env.NODE_ENV = prevEnv;
      if (prevSecret === undefined) {
        delete process.env.JWT_SECRET;
      } else {
        process.env.JWT_SECRET = prevSecret;
      }
    }
  });

  it('mergeVaultConfig defers localEncryptionKey evaluation unless accessed or overridden', () => {
    delete process.env.VAULT_LOCAL_ENCRYPTION_KEY;
    const overridden = mergeVaultConfig({
      localEncryptionKey: 'test-aes-key-for-local-fallback-32b',
    });
    expect(overridden.localEncryptionKey).toBe(
      'test-aes-key-for-local-fallback-32b',
    );

    const lazy = mergeVaultConfig({ enabled: true });
    expect(lazy.enabled).toBe(true);
    expect(() => lazy.localEncryptionKey).toThrow(
      /VAULT_LOCAL_ENCRYPTION_KEY must be configured/i,
    );
  });
});
