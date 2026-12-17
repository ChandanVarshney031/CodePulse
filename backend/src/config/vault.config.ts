import * as crypto from 'node:crypto';

export interface VaultConfig {
  enabled: boolean;
  endpoint: string;
  roleId?: string;
  secretId?: string;
  token?: string;
  databaseEnginePath: string; // default: database
  databaseRole: string; // default: codepulse-app
  redisEnginePath: string; // default: redis or secret/data/codepulse/redis
  redisRole: string; // default: codepulse-redis
  jwtSecretPath: string; // default: secret/data/codepulse/jwt
  jwtRotationIntervalMs: number; // default: 30 days or configurable
  dualKeyWindowMs: number; // default: 86400000 (24 hours for seamless overlap)
  leaseRenewalThresholdRatio: number; // default: 0.85 (renew when 85% of TTL elapsed)
  spikeAnomalyThresholdPerMin: number; // default: 60 credential reads/min
  thirdPartySecretPath: string; // default: secret/data/codepulse/third-party
  thirdPartyRotationIntervalMs: number; // default: 30 days (30 * 24 * 60 * 60 * 1000)
  localEncryptionKey: string; // AES-256 key for fallback encrypted secrets
}

export function resolveLocalEncryptionKey(
  rawKey: string | undefined = process.env.VAULT_LOCAL_ENCRYPTION_KEY,
): string {
  if (!rawKey) {
    throw new Error(
      'VAULT_LOCAL_ENCRYPTION_KEY must be configured; fallback encryption keys are disabled.',
    );
  }

  if (Buffer.byteLength(rawKey, 'utf8') !== 32) {
    throw new Error(
      'VAULT_LOCAL_ENCRYPTION_KEY must be exactly 32 bytes for AES-256 encryption.',
    );
  }

  return rawKey;
}

export function createVaultConfig(
  env: NodeJS.ProcessEnv = process.env,
): VaultConfig {
  return {
    enabled: env.VAULT_ENABLED === 'true',
    endpoint: env.VAULT_ADDR || 'http://127.0.0.1:8200',
    roleId: env.VAULT_ROLE_ID,
    secretId: env.VAULT_SECRET_ID,
    token: env.VAULT_TOKEN,
    databaseEnginePath: env.VAULT_DB_ENGINE_PATH || 'database',
    databaseRole: env.VAULT_DB_ROLE || 'codepulse-app',
    redisEnginePath: env.VAULT_REDIS_ENGINE_PATH || 'redis',
    redisRole: env.VAULT_REDIS_ROLE || 'codepulse-redis',
    jwtSecretPath: env.VAULT_JWT_SECRET_PATH || 'secret/data/codepulse/jwt',
    jwtRotationIntervalMs:
      Number(env.VAULT_JWT_ROTATION_INTERVAL_MS) || 24 * 60 * 60 * 1000, // 24 hours (fits in 32-bit signed int to prevent Node.js 1ms overflow)
    dualKeyWindowMs:
      Number(env.VAULT_DUAL_KEY_WINDOW_MS) || 24 * 60 * 60 * 1000, // 24 hours overlap
    leaseRenewalThresholdRatio: Number(env.VAULT_LEASE_RENEWAL_RATIO) || 0.85,
    spikeAnomalyThresholdPerMin:
      Number(env.VAULT_ANOMALY_THRESHOLD_PER_MIN) || 60,
    thirdPartySecretPath:
      env.VAULT_THIRD_PARTY_PATH || 'secret/data/codepulse/third-party',
    thirdPartyRotationIntervalMs:
      Number(env.VAULT_THIRD_PARTY_ROTATION_MS) || 24 * 60 * 60 * 1000, // 24 hours (fits in 32-bit signed int to prevent Node.js 1ms overflow)
    localEncryptionKey: resolveLocalEncryptionKey(
      env.VAULT_LOCAL_ENCRYPTION_KEY,
    ),
  };
}

export const defaultVaultConfig: VaultConfig = {
  enabled: process.env.VAULT_ENABLED === 'true',
  endpoint: process.env.VAULT_ADDR || 'http://127.0.0.1:8200',
  roleId: process.env.VAULT_ROLE_ID,
  secretId: process.env.VAULT_SECRET_ID,
  token: process.env.VAULT_TOKEN,
  databaseEnginePath: process.env.VAULT_DB_ENGINE_PATH || 'database',
  databaseRole: process.env.VAULT_DB_ROLE || 'codepulse-app',
  redisEnginePath: process.env.VAULT_REDIS_ENGINE_PATH || 'redis',
  redisRole: process.env.VAULT_REDIS_ROLE || 'codepulse-redis',
  jwtSecretPath:
    process.env.VAULT_JWT_SECRET_PATH || 'secret/data/codepulse/jwt',
  jwtRotationIntervalMs:
    Number(process.env.VAULT_JWT_ROTATION_INTERVAL_MS) || 24 * 60 * 60 * 1000, // 24 hours (fits in 32-bit signed int to prevent Node.js 1ms overflow)
  dualKeyWindowMs:
    Number(process.env.VAULT_DUAL_KEY_WINDOW_MS) || 24 * 60 * 60 * 1000, // 24 hours overlap
  leaseRenewalThresholdRatio:
    Number(process.env.VAULT_LEASE_RENEWAL_RATIO) || 0.85,
  spikeAnomalyThresholdPerMin:
    Number(process.env.VAULT_ANOMALY_THRESHOLD_PER_MIN) || 60,
  thirdPartySecretPath:
    process.env.VAULT_THIRD_PARTY_PATH || 'secret/data/codepulse/third-party',
  thirdPartyRotationIntervalMs:
    Number(process.env.VAULT_THIRD_PARTY_ROTATION_MS) || 24 * 60 * 60 * 1000, // 24 hours (fits in 32-bit signed int to prevent Node.js 1ms overflow)
  get localEncryptionKey(): string {
    return resolveLocalEncryptionKey(process.env.VAULT_LOCAL_ENCRYPTION_KEY);
  },
};

/**
 * Merges defaultVaultConfig with optional overrides without eagerly evaluating
 * the localEncryptionKey getter unless explicitly accessed.
 */
export function mergeVaultConfig(
  customConfig?: Partial<VaultConfig>,
): VaultConfig {
  const descriptors = Object.getOwnPropertyDescriptors(defaultVaultConfig);
  delete (descriptors as Partial<typeof descriptors>).localEncryptionKey;
  const merged = Object.defineProperties({}, descriptors) as VaultConfig;

  if (customConfig) {
    for (const [key, value] of Object.entries(customConfig)) {
      if (value !== undefined) {
        (merged as unknown as Record<string, unknown>)[key] = value;
      }
    }
  }

  if (!customConfig || customConfig.localEncryptionKey === undefined) {
    Object.defineProperty(merged, 'localEncryptionKey', {
      enumerable: true,
      configurable: true,
      get: () =>
        resolveLocalEncryptionKey(process.env.VAULT_LOCAL_ENCRYPTION_KEY),
    });
  }

  return merged;
}

/**
 * Resolves the initial JWT signing key from JWT_SECRET, failing closed outside
 * test environments and using an ephemeral per-instance CSPRNG key in tests.
 */
export function resolveInitialJwtKey(serviceName: string): string {
  if (process.env.JWT_SECRET) {
    return process.env.JWT_SECRET;
  }
  if (process.env.NODE_ENV === 'test') {
    return crypto.randomBytes(32).toString('hex');
  }
  throw new Error(
    `JWT_SECRET must be configured for ${serviceName}; hardcoded fallback secrets are disabled.`,
  );
}
