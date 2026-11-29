/**
 * Centralized L1 (In-Memory) + L2 (Redis) cache utility with stampede protection.
 *
 * - L1 Map cache (bounded, per-worker) prevents Redis/MongoDB saturation during
 *   high-concurrency traffic spikes even when Redis is offline.
 * - In-flight promise coalescing ensures 3,000 concurrent cache misses trigger
 *   only 1 database query instead of 3,000.
 */
import { redis } from '../config/redis.js';
import logger from '../config/logger.js';

const L1_MAX_ENTRIES = 500;
const l1Store = new Map();
const inFlight = new Map();

const isRedisReady = () => redis.status === 'ready';

const getL1 = (key) => {
  const entry = l1Store.get(key);
  if (!entry) return null;
  if (Date.now() > entry.expiresAt) {
    l1Store.delete(key);
    return null;
  }
  return entry.value;
};

const setL1 = (key, value, ttlSeconds) => {
  if (l1Store.size >= L1_MAX_ENTRIES) {
    const oldestKey = l1Store.keys().next().value;
    if (oldestKey !== undefined) l1Store.delete(oldestKey);
  }
  l1Store.set(key, {
    value,
    expiresAt: Date.now() + ttlSeconds * 1000,
  });
};

// ─── Low-level primitives ────────────────────────────────────────────────────

/** Retrieve a JSON value from L1 or Redis cache. Returns `null` on miss. */
export const getCache = async (key) => {
  const l1Hit = getL1(key);
  if (l1Hit !== null) return l1Hit;

  if (!isRedisReady()) return null;
  try {
    const raw = await redis.get(key);
    if (!raw) return null;
    const parsed = JSON.parse(raw);
    setL1(key, parsed, 15);
    return parsed;
  } catch (err) {
    logger.warn(`[Cache] getCache(${key}): ${err.message}`);
    return null;
  }
};

/** Store a JSON-serialisable value with a TTL (seconds, default 5 min). */
export const setCache = async (key, value, ttlSeconds = 300) => {
  setL1(key, value, Math.min(ttlSeconds, 30));

  if (!isRedisReady()) return;
  try {
    await redis.set(key, JSON.stringify(value), 'EX', ttlSeconds);
  } catch (err) {
    logger.warn(`[Cache] setCache(${key}): ${err.message}`);
  }
};

/** Delete a single key from L1 and Redis. */
export const deleteCache = async (key) => {
  l1Store.delete(key);
  if (!isRedisReady()) return;
  try {
    await redis.del(key);
  } catch (err) {
    logger.warn(`[Cache] deleteCache(${key}): ${err.message}`);
  }
};

/**
 * Delete all keys matching a glob pattern (e.g. `restaurants:*`).
 */
export const deleteCacheByPattern = async (pattern) => {
  const prefix = pattern.replace(/\*.*$/, '');
  for (const k of l1Store.keys()) {
    if (k.startsWith(prefix)) l1Store.delete(k);
  }

  if (!isRedisReady()) return;
  try {
    let cursor = '0';
    const keys = [];
    do {
      const [next, batch] = await redis.scan(cursor, 'MATCH', pattern, 'COUNT', 100);
      cursor = next;
      keys.push(...batch);
    } while (cursor !== '0');

    if (keys.length > 0) {
      await redis.del(...keys);
    }
  } catch (err) {
    logger.warn(`[Cache] deleteCacheByPattern(${pattern}): ${err.message}`);
  }
};

// ─── Cache-Aside + Stampede Coalescing ───────────────────────────────────────

/**
 * Cache-aside with single-flight coalescing: returns cached value when present,
 * otherwise deduplicates concurrent `fetchFn` calls for the same key.
 */
export const getOrSetCache = async (key, fetchFn, ttlSeconds = 30) => {
  const cached = await getCache(key);
  if (cached !== null) return cached;

  if (inFlight.has(key)) {
    return inFlight.get(key);
  }

  const promise = (async () => {
    try {
      const result = await fetchFn();
      if (result !== null && result !== undefined) {
        await setCache(key, result, ttlSeconds);
      }
      return result;
    } finally {
      inFlight.delete(key);
    }
  })();

  inFlight.set(key, promise);
  return promise;
};
