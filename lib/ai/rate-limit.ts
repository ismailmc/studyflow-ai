/**
 * Server-side sliding-window rate limiter for StudyFlow AI Guidance endpoints.
 * Keyed primarily by authenticated Supabase userId with client IP fallback.
 */

export interface RateLimitConfig {
  /** Maximum requests allowed within `windowMs`. Default: 20 */
  maxRequests?: number
  /** Sliding window duration in milliseconds. Default: 60_000 (60 seconds) */
  windowMs?: number
}

export interface RateLimitResult {
  allowed: boolean
  limit: number
  remaining: number
  resetAt: string
  resetEpochSeconds: number
  retryAfterSeconds: number
}

interface RateLimitBucket {
  timestamps: number[]
  lastSeenMs: number
}

const DEFAULT_MAX_REQUESTS = 20
const DEFAULT_WINDOW_MS = 60_000
const MAX_TRACKED_BUCKETS = 2_000

const globalForRateLimit = globalThis as unknown as {
  __studyflowGuidanceRateLimitStore?: Map<string, RateLimitBucket>
}

function getRateLimitStore(): Map<string, RateLimitBucket> {
  if (!globalForRateLimit.__studyflowGuidanceRateLimitStore) {
    globalForRateLimit.__studyflowGuidanceRateLimitStore = new Map<
      string,
      RateLimitBucket
    >()
  }
  return globalForRateLimit.__studyflowGuidanceRateLimitStore
}

/**
 * Extracts a stable client identifier: prefers authenticated `userId`,
 * otherwise falls back to standard reverse-proxy IP headers.
 */
export function resolveRateLimitKey(
  request: Request,
  userId?: string | null
): string {
  const trimmedUserId = userId?.trim()
  if (trimmedUserId) {
    return `user:${trimmedUserId}`
  }

  const forwardedFor = request.headers.get('x-forwarded-for')
  if (forwardedFor) {
    const firstIp = forwardedFor.split(',')[0]?.trim()
    if (firstIp) {
      return `ip:${firstIp}`
    }
  }

  const realIp =
    request.headers.get('x-real-ip')?.trim() ||
    request.headers.get('cf-connecting-ip')?.trim()

  if (realIp) {
    return `ip:${realIp}`
  }

  return 'ip:anonymous'
}

function pruneExpiredBuckets(
  store: Map<string, RateLimitBucket>,
  nowMs: number,
  windowMs: number
): void {
  if (store.size <= MAX_TRACKED_BUCKETS) {
    return
  }

  const cutoffMs = nowMs - windowMs
  for (const [key, bucket] of store.entries()) {
    if (bucket.lastSeenMs <= cutoffMs) {
      store.delete(key)
    }
  }
}

/**
 * Evaluates and records a request against the sliding-window limiter.
 */
export function checkGuidanceRateLimit(
  key: string,
  config: RateLimitConfig = {}
): RateLimitResult {
  const maxRequests = Math.max(1, config.maxRequests ?? DEFAULT_MAX_REQUESTS)
  const windowMs = Math.max(1_000, config.windowMs ?? DEFAULT_WINDOW_MS)
  const nowMs = Date.now()
  const windowStartMs = nowMs - windowMs

  const store = getRateLimitStore()
  pruneExpiredBuckets(store, nowMs, windowMs)

  const existing = store.get(key)
  const activeTimestamps = existing
    ? existing.timestamps.filter((ts) => ts > windowStartMs)
    : []

  if (activeTimestamps.length >= maxRequests) {
    const oldestInWindow = activeTimestamps[0] ?? nowMs
    const resetTimeMs = oldestInWindow + windowMs
    const retryAfterSeconds = Math.max(
      1,
      Math.ceil((resetTimeMs - nowMs) / 1_000)
    )

    store.set(key, {
      timestamps: activeTimestamps,
      lastSeenMs: nowMs,
    })

    return {
      allowed: false,
      limit: maxRequests,
      remaining: 0,
      resetAt: new Date(resetTimeMs).toISOString(),
      resetEpochSeconds: Math.ceil(resetTimeMs / 1_000),
      retryAfterSeconds,
    }
  }

  activeTimestamps.push(nowMs)
  store.set(key, {
    timestamps: activeTimestamps,
    lastSeenMs: nowMs,
  })

  const oldestInWindow = activeTimestamps[0] ?? nowMs
  const resetTimeMs = oldestInWindow + windowMs
  const remaining = Math.max(0, maxRequests - activeTimestamps.length)

  return {
    allowed: true,
    limit: maxRequests,
    remaining,
    resetAt: new Date(resetTimeMs).toISOString(),
    resetEpochSeconds: Math.ceil(resetTimeMs / 1_000),
    retryAfterSeconds: 0,
  }
}

/**
 * Builds standard HTTP `X-RateLimit-*` and `Retry-After` response headers.
 */
export function buildRateLimitHeaders(
  result: RateLimitResult
): Record<string, string> {
  const headers: Record<string, string> = {
    'X-RateLimit-Limit': String(result.limit),
    'X-RateLimit-Remaining': String(result.remaining),
    'X-RateLimit-Reset': String(result.resetEpochSeconds),
  }

  if (!result.allowed && result.retryAfterSeconds > 0) {
    headers['Retry-After'] = String(result.retryAfterSeconds)
  }

  return headers
}
