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
