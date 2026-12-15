import rateLimit from 'express-rate-limit';

const buildLimiter = ({ windowMs, limit, message, config }) => {
  const effectiveLimit = config.nodeEnv === 'test' ? 10000 : limit;
  return rateLimit({
    windowMs,
    limit: effectiveLimit,
    standardHeaders: 'draft-8',
    legacyHeaders: false,
    handler: (req, res) => {
      res.status(429).json({
        error: {
          code: 'RATE_LIMITED',
          message,
        },
      });
    },
  });
};

export const createRateLimiters = (config) => ({
  auth: buildLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 30,
    message: 'Too many authentication attempts. Please try again shortly.',
    config,
  }),
  upload: buildLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 40,
    message: 'Too many uploads in a short period. Please wait a moment.',
    config,
  }),
  view: buildLimiter({
    windowMs: 60 * 1000,
    limit: 60,
    message: 'Too many view submissions. Please slow down.',
    config,
  }),
  report: buildLimiter({
    windowMs: 15 * 60 * 1000,
    limit: 20,
    message: 'Too many reports submitted recently. Please try again later.',
    config,
  }),
});
