import pino from 'pino'

const env = process.env.NODE_ENV
const isTest = env === 'test'
const isProduction = env === 'production'

// pino-pretty is a devDependency: use it only in development
// and only if it is actually installed (npm ci --omit=dev skips it)
function canUsePrettyLogs(): boolean {
  if (isTest || isProduction) return false
  try {
    import.meta.resolve('pino-pretty')
    return true
  } catch {
    return false
  }
}

// One logger for the whole app: import it wherever logging is needed
const logger = pino({
  // Silent in tests to keep test output clean
  level: isTest ? 'silent' : 'info',
  // Never write secrets to the log
  redact: {
    paths: ['req.headers.authorization', 'req.headers.cookie', 'password', 'accessToken', 'refreshToken'],
    censor: '[REDACTED]',
  },
  // Pretty output in development, plain JSON in production
  transport: canUsePrettyLogs() ? { target: 'pino-pretty' } : undefined,
})

export default logger