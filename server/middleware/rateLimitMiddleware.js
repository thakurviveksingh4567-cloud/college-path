/**
 * Lightweight Sliding-Window In-Memory Rate Limiter Middleware
 * Avoids unnecessary external dependencies while protecting sensitive endpoints.
 */

export function createRateLimiter({
  windowMs = 15 * 60 * 1000,
  maxRequests = 100,
  message = 'Too many requests. Please try again later.'
} = {}) {
  const hits = new Map();

  const cleanup = setInterval(() => {
    const cutoff = Date.now() - windowMs;
    for (const [key, timestamps] of hits.entries()) {
      const recent = timestamps.filter(ts => ts > cutoff);
      if (recent.length === 0) {
        hits.delete(key);
      } else {
        hits.set(key, recent);
      }
    }
  }, Math.min(windowMs, 60 * 1000));

  if (typeof cleanup.unref === 'function') {
    cleanup.unref();
  }

  return function rateLimiter(req, res, next) {
    // Allow bypassing rate limit explicitly only when test flag is not active, or key per route+IP
    const ip = req.ip || req.headers['x-forwarded-for'] || req.socket?.remoteAddress || 'unknown';
    const key = `${req.baseUrl}:${req.path}:${ip}`;
    const now = Date.now();
    const cutoff = now - windowMs;

    const existing = (hits.get(key) || []).filter(ts => ts > cutoff);
    if (existing.length >= maxRequests) {
      const oldest = existing[0];
      const retryAfterSec = Math.max(1, Math.ceil((oldest + windowMs - now) / 1000));
      res.setHeader('Retry-After', String(retryAfterSec));
      return res.status(429).json({
        success: false,
        message,
        retryAfterSeconds: retryAfterSec
      });
    }

    existing.push(now);
    hits.set(key, existing);
    return next();
  };
}
