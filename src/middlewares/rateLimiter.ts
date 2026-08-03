import rateLimit, { type Options } from 'express-rate-limit';
import { config } from '../config';
import { httpStatus } from '../shared/httpStatus';

const buildHandler = (message: string): Partial<Options> => ({
  standardHeaders: 'draft-7',
  legacyHeaders: false,
  // Rate limiting is disabled during tests so the suite is not throttled.
  skip: () => config.isTest,
  handler: (_req, res) => {
    res.status(httpStatus.TOO_MANY_REQUESTS).json({
      success: false,
      statusCode: httpStatus.TOO_MANY_REQUESTS,
      message,
      errorDetails: [{ path: '', message }],
    });
  },
});

/** Baseline limiter applied to the whole API surface. */
export const apiLimiter = rateLimit({
  windowMs: config.rateLimit.windowMs,
  limit: config.rateLimit.max,
  ...buildHandler('Too many requests. Please try again later.'),
});

/** Tighter limiter for credential endpoints to blunt brute-force attempts. */
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 20,
  ...buildHandler('Too many authentication attempts. Please try again in 15 minutes.'),
});
