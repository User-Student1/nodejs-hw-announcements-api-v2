// Runs before every test file
// Safety net: never run tests against the main database
if (!process.env.DATABASE_URL?.includes('_test')) {
  throw new Error('Tests must use the test database: DATABASE_URL must point to a *_test database')
}