interface WindowEntry {
  count: number;
  expiresAt: number;
}

const attemptWindows = new Map<string, WindowEntry>();
const MAX_ENTRIES = 5000;

function pruneExpired(now: number): void {
  if (attemptWindows.size < MAX_ENTRIES) return;
  for (const [k, entry] of attemptWindows.entries()) {
    if (entry.expiresAt <= now) {
      attemptWindows.delete(k);
    }
  }
  while (attemptWindows.size >= MAX_ENTRIES) {
    const oldestKey = attemptWindows.keys().next().value;
    if (oldestKey === undefined) break;
    attemptWindows.delete(oldestKey);
  }
}

/**
 * Checks whether a key is currently blocked (count >= maxCount within window) without incrementing.
 */
export function isRateLimited(key: string, maxCount: number): boolean {
  const now = Date.now();
  const entry = attemptWindows.get(key);
  if (!entry) return false;
  if (entry.expiresAt <= now) {
    attemptWindows.delete(key);
    return false;
  }
  return entry.count >= maxCount;
}

/**
 * Increments a sliding/fixed window counter and returns whether the request/attempt is now at or over the limit.
 */
export function recordAttempt(
  key: string,
  maxCount: number,
  windowMs: number
): { limited: boolean; count: number; retryAfterSeconds: number } {
  const now = Date.now();
  pruneExpired(now);

  const existing = attemptWindows.get(key);
  if (!existing || existing.expiresAt <= now) {
    attemptWindows.set(key, { count: 1, expiresAt: now + windowMs });
    return {
      limited: 1 > maxCount,
      count: 1,
      retryAfterSeconds: Math.ceil(windowMs / 1000),
    };
  }

  existing.count += 1;
  return {
    limited: existing.count > maxCount,
    count: existing.count,
    retryAfterSeconds: Math.max(1, Math.ceil((existing.expiresAt - now) / 1000)),
  };
}

/**
 * Records a failed code verification attempt. Returns `locked: true` once `maxFailures` is reached.
 */
export function recordCodeFailure(
  key: string,
  maxFailures: number,
  lockWindowMs: number
): { locked: boolean; failures: number } {
  const now = Date.now();
  pruneExpired(now);

  const existing = attemptWindows.get(key);
  if (!existing || existing.expiresAt <= now) {
    attemptWindows.set(key, { count: 1, expiresAt: now + lockWindowMs });
    return { locked: 1 >= maxFailures, failures: 1 };
  }

  existing.count += 1;
  // Reset lock timer when reaching lockout threshold
  if (existing.count === maxFailures) {
    existing.expiresAt = now + lockWindowMs;
  }
  return { locked: existing.count >= maxFailures, failures: existing.count };
}

/**
 * Clears tracked attempts/failures after a successful action or newly issued code.
 */
export function clearAttempts(key: string): void {
  attemptWindows.delete(key);
}

/**
 * Memory-bounded key-value map with per-entry TTL and FIFO eviction when full.
 */
export class BoundedTtlMap<V> {
  private readonly store = new Map<string, { value: V; expiresAt: number }>();

  constructor(private readonly maxEntries = 5000) {}

  private prune(now: number): void {
    if (this.store.size < this.maxEntries) return;
    for (const [k, entry] of this.store.entries()) {
      if (entry.expiresAt <= now) {
        this.store.delete(k);
      }
    }
    while (this.store.size >= this.maxEntries) {
      const oldestKey = this.store.keys().next().value;
      if (oldestKey === undefined) break;
      this.store.delete(oldestKey);
    }
  }

  get(key: string): V | undefined {
    const entry = this.store.get(key);
    if (!entry) return undefined;
    if (entry.expiresAt <= Date.now()) {
      this.store.delete(key);
      return undefined;
    }
    return entry.value;
  }

  has(key: string): boolean {
    return this.get(key) !== undefined;
  }

  set(key: string, value: V, ttlMs: number): void {
    const now = Date.now();
    this.prune(now);
    this.store.set(key, { value, expiresAt: now + ttlMs });
  }

  take(key: string): V | undefined {
    const val = this.get(key);
    if (val !== undefined) {
      this.store.delete(key);
    }
    return val;
  }

  delete(key: string): void {
    this.store.delete(key);
  }
}
