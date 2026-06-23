import redis from './redis';
import logger from './logger';

/**
 * Centralized Redis cache helper with JSON serialization.
 * Used by all services for consistent cache read/write/invalidation.
 */

export interface CacheOptions {
  /** TTL in seconds */
  ttl: number;
  /** Key prefix (e.g. 'campaigns:list', 'beneficiary') */
  prefix: string;
}

/**
 * Build a cache key from prefix + a deterministic hash of the params.
 */
export function buildCacheKey(prefix: string, params: Record<string, unknown>): string {
  const sorted = Object.keys(params)
    .sort()
    .reduce((acc, key) => {
      const val = params[key];
      if (val !== undefined && val !== null) {
        acc[key] = val;
      }
      return acc;
    }, {} as Record<string, unknown>);
  const hash = JSON.stringify(sorted);
  return `${prefix}:${Buffer.from(hash).toString('base64').replace(/[/+=]/g, '_').slice(0, 40)}`;
}

/**
 * Get a cached value. Returns null on miss or Redis error.
 */
export async function cacheGet<T>(key: string): Promise<T | null> {
  try {
    const raw = await redis.get(key);
    if (raw) {
      return JSON.parse(raw) as T;
    }
    return null;
  } catch (err) {
    logger.warn(`Cache get failed for ${key}`, err);
    return null;
  }
}

/**
 * Set a cached value with TTL.
 */
export async function cacheSet<T>(key: string, value: T, ttlSeconds: number): Promise<void> {
  try {
    await redis.setex(key, ttlSeconds, JSON.stringify(value));
  } catch (err) {
    logger.warn(`Cache set failed for ${key}`, err);
  }
}

/**
 * Delete a specific cache key.
 */
export async function cacheDel(key: string): Promise<void> {
  try {
    await redis.del(key);
  } catch (err) {
    logger.warn(`Cache del failed for ${key}`, err);
  }
}

/**
 * Invalidate all keys matching a prefix pattern.
 * Uses SCAN to avoid blocking Redis.
 */
export async function cacheInvalidatePrefix(prefix: string): Promise<void> {
  try {
    let cursor = '0';
    do {
      const result = await redis.scan(cursor, 'MATCH', `${prefix}:*`, 'COUNT', 100);
      cursor = result[0];
      const keys = result[1];
      if (keys.length > 0) {
        await redis.del(...keys);
      }
    } while (cursor !== '0');
    logger.info(`Cache invalidated for prefix: ${prefix}`);
  } catch (err) {
    logger.warn(`Cache prefix invalidation failed for ${prefix}`, err);
  }
}

/**
 * Cache-aside wrapper: check cache first, call fetcher on miss, store result.
 */
export async function cacheAside<T>(
  key: string,
  ttlSeconds: number,
  fetcher: () => Promise<T>
): Promise<T> {
  const cached = await cacheGet<T>(key);
  if (cached !== null) {
    return cached;
  }
  const result = await fetcher();
  await cacheSet(key, result, ttlSeconds);
  return result;
}

// TTL constants (in seconds)
export const CACHE_TTL = {
  CAMPAIGN_LISTINGS: 300,    // 5 minutes
  BENEFICIARY_PROFILE: 600,  // 10 minutes
  ANALYTICS_AGGREGATION: 3600, // 1 hour
  SEARCH_RESULTS: 120,        // 2 minutes
} as const;
