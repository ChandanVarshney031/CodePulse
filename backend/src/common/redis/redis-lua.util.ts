import { createHash } from 'node:crypto';

export interface RedisEvalShaClient {
  evalsha?: (
    sha1: string,
    numkeys: number,
    ...args: (string | number)[]
  ) => Promise<unknown>;
  script?: (command: 'LOAD', script: string) => Promise<string>;
}

/**
 * Computes the Redis SHA-1 script identifier for a static Lua script.
 */
export function computeLuaScriptSha(script: string): string {
  return createHash('sha1').update(script).digest('hex');
}

/**
 * Executes a static Redis Lua script using EVALSHA with automatic SCRIPT LOAD on NOSCRIPT.
 */
export async function executeRedisLuaSha(
  client: RedisEvalShaClient,
  script: string,
  sha1: string,
  numKeys: number,
  ...args: (string | number)[]
): Promise<unknown> {
  if (typeof client.evalsha !== 'function') {
    throw new Error('Redis client does not support evalsha');
  }
  try {
    return await client.evalsha(sha1, numKeys, ...args);
  } catch (err: unknown) {
    const msg = err instanceof Error ? err.message : String(err);
    if (msg.includes('NOSCRIPT') && typeof client.script === 'function') {
      const loadedSha = await client.script('LOAD', script);
      return client.evalsha(loadedSha, numKeys, ...args);
    }
    throw err;
  }
}
