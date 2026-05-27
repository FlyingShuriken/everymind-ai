/**
 * In-memory per-user rate limiter (fixed-window token bucket).
 *
 * CAVEAT: This stores buckets in a process-local `Map`. It is NOT safe for
 * multi-instance / serverless deployments where requests may land on different
 * workers — each worker has its own counter, so the effective limit becomes
 * `max * numWorkers`. It is intended as a lightweight first line of defense
 * for single-instance deployments and local development.
 *
 * TODO: Swap for a distributed store (e.g. Upstash Redis via `@upstash/ratelimit`)
 * once the app is deployed to multiple instances.
 */

export interface RateLimitOptions {
  /** Bucket identifier (e.g., "tutor", "generate"). */
  bucket: string;
  /** Max requests in the window. */
  max: number;
  /** Window size in milliseconds. */
  windowMs: number;
}

export interface RateLimitResult {
  success: boolean;
  remaining: number;
  resetAt: number;
  retryAfterSec?: number;
}

interface BucketState {
  count: number;
  resetAt: number;
}

const buckets = new Map<string, BucketState>();

function cleanup(now: number): void {
  for (const [key, state] of buckets) {
    if (state.resetAt <= now) {
      buckets.delete(key);
    }
  }
}

export function checkRateLimit(
  userId: string,
  opts: RateLimitOptions,
): RateLimitResult {
  const now = Date.now();

  // Probabilistic cleanup of expired buckets (~1% of calls).
  if (Math.random() < 0.01) {
    cleanup(now);
  }

  const key = `${opts.bucket}:${userId}`;
  let state = buckets.get(key);

  if (!state || state.resetAt <= now) {
    state = { count: 1, resetAt: now + opts.windowMs };
    buckets.set(key, state);
    return {
      success: true,
      remaining: Math.max(0, opts.max - 1),
      resetAt: state.resetAt,
    };
  }

  state.count += 1;

  if (state.count > opts.max) {
    const retryAfterSec = Math.max(1, Math.ceil((state.resetAt - now) / 1000));
    return {
      success: false,
      remaining: 0,
      resetAt: state.resetAt,
      retryAfterSec,
    };
  }

  return {
    success: true,
    remaining: Math.max(0, opts.max - state.count),
    resetAt: state.resetAt,
  };
}

/** Test-only: reset all buckets. */
export function __resetRateLimitBuckets(): void {
  buckets.clear();
}
