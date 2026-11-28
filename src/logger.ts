import pino from 'pino'

// One logger for the whole app: import it wherever logging is needed
const logger = pino({
  // Silent in tests to keep test output clean
  level: process.env.NODE_ENV === 'test' ? 'silent' : 'info',
  // Never write secrets to the log
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'password', 'accessToken', 'refreshToken'],
    censor: '[REDACTED]',
  },
  // Pretty output for development; plain (and silent) in tests
  transport: process.env.NODE_ENV === 'test' ? undefined : { target: 'pino-pretty' },
})

export default logger