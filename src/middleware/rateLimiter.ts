import { rateLimit } from 'express-rate-limit'

// Auth routes: max 10 requests per IP per 15 minutes
export const authLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  limit: 10,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Too many requests, please try again later' },
  // Tests send many auth requests in a row, so the limit is off in test mode
  skip: () => process.env.NODE_ENV === 'test',
})