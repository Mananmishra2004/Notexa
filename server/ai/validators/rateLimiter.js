const buckets = new Map();

export function createUserRateLimiter({ windowMs, maxRequests, keyPrefix }) {
  return function rateLimitMiddleware(req, res, next) {
    const userId = req.user?.id || req.ip || 'anon';
    const key = `${keyPrefix}:${userId}`;
    const now = Date.now();
    const cutoff = now - windowMs;

    const existing = (buckets.get(key) || []).filter((ts) => ts > cutoff);
    if (existing.length >= maxRequests) {
      return res.status(429).json({
        error: 'Too many AI requests. Please wait a few seconds before trying again.',
      });
    }
    existing.push(now);
    buckets.set(key, existing);

    // Periodic cleanup when map grows large
    if (buckets.size > 2000) {
      for (const [bKey, list] of buckets.entries()) {
        if (list.length === 0 || list[list.length - 1] < cutoff) {
          buckets.delete(bKey);
        }
      }
    }
    return next();
  };
}

export const aiChatRateLimit = createUserRateLimiter({
  windowMs: 60_000,
  maxRequests: 25,
  keyPrefix: 'ai_chat',
});

export const aiIndexRateLimit = createUserRateLimiter({
  windowMs: 5 * 60_000,
  maxRequests: 20,
  keyPrefix: 'ai_index',
});
