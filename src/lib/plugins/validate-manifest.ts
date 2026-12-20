import {
  ALL_PLUGIN_PERMISSIONS,
  type PluginManifest,
  type PluginPermission,
} from '@/types/plugin-manifest';

const SEMVER_REGEX =
  /^(0|[1-9]\d*)\.(0|[1-9]\d*)\.(0|[1-9]\d*)(?:-((?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*)(?:\.(?:0|[1-9]\d*|\d*[a-zA-Z-][0-9a-zA-Z-]*))*))?(?:\+([0-9a-zA-Z-]+(?:\.[0-9a-zA-Z-]+)*))?$/;

const ALLOWED_PERMISSIONS_SET: ReadonlySet<string> = new Set(ALL_PLUGIN_PERMISSIONS);

export interface PluginManifestValidationResult {
  valid: boolean;
  errors: string[];
}

export function validatePluginManifest(input: unknown): PluginManifestValidationResult {
  const errors: string[] = [];
  if (!input || typeof input !== 'object') {
    return { valid: false, errors: ['Manifest must be a non-null object'] };
  }

  const candidate = input as Partial<PluginManifest>;

  if (typeof candidate.id !== 'string' || !candidate.id.trim()) {
    errors.push('id must be a non-empty string');
  }
  if (typeof candidate.name !== 'string' || !candidate.name.trim()) {
    errors.push('name must be a non-empty string');
  }
  if (typeof candidate.version !== 'string' || !SEMVER_REGEX.test(candidate.version)) {
    errors.push(`version must be a valid semver string, received: ${String(candidate.version)}`);
  }
  if (typeof candidate.author !== 'string' || !candidate.author.trim()) {
    errors.push('author must be a non-empty string');
  }
  if (!Array.isArray(candidate.permissions)) {
    errors.push('permissions must be an array');
  } else {
    for (const perm of candidate.permissions) {
      if (typeof perm !== 'string' || !ALLOWED_PERMISSIONS_SET.has(perm as PluginPermission)) {
        errors.push(`Unknown permission scope: ${String(perm)}`);
      }
    }
  }

  return { valid: errors.length === 0, errors };
}
