import { describe, it, expect, afterAll } from 'vitest'
import request from 'supertest'
import bcrypt from 'bcrypt'
import jwt from 'jsonwebtoken'
import app from '../app.ts'
import prisma from '../prisma/client.ts'
import { createTokens } from '../src/controllers/auth.controller.ts'

// Safety net: never run tests against the main database
if (!process.env.DATABASE_URL?.includes('_test')) {
  throw new Error('Tests must use the test database: DATABASE_URL must point to a *_test database')
}

// Unique test user for every run
const stamp = Date.now()
const testUser = {
  username: `test_${stamp}`,
  email: `test_${stamp}@example.com`,
  password: 'secret123',
  name: 'Test User',
}

// Clean up: remove test users (their refresh tokens are deleted by cascade)
afterAll(async () => {
  await prisma.user.deleteMany({ where: { username: { startsWith: 'test_' } } })
  await prisma.$disconnect()
})

describe('Password hashing (unit)', () => {
  it('hashes a password and verifies it with bcrypt.compare', async () => {
    const hash = await bcrypt.hash('secret123', 10)

    expect(hash).not.toBe('secret123')
    expect(await bcrypt.compare('secret123', hash)).toBe(true)
    expect(await bcrypt.compare('wrong-password', hash)).toBe(false)
  })
})

describe('Token generation (unit)', () => {
  it('creates an access token for 15 minutes and a refresh token for 7 days', () => {
    const { accessToken, refreshToken } = createTokens(42)
    const access = jwt.decode(accessToken) as jwt.JwtPayload
    const refresh = jwt.decode(refreshToken) as jwt.JwtPayload

    expect(access.sub).toBe('42')
    expect(access.type).toBe('access')
    expect(access.exp! - access.iat!).toBe(15 * 60)

    expect(refresh.sub).toBe('42')
    expect(refresh.type).toBe('refresh')
    expect(refresh.exp! - refresh.iat!).toBe(7 * 24 * 60 * 60)
  })

  it('creates a unique refresh token every time', () => {
    const first = createTokens(1).refreshToken
    const second = createTokens(1).refreshToken

    expect(first).not.toBe(second)
  })
})

describe('POST /auth/register (integration)', () => {
  it('returns 201 with a token pair and without the password', async () => {
    const res = await request(app).post('/auth/register').send(testUser)

    expect(res.status).toBe(201)
    expect(res.body.user.username).toBe(testUser.username)
    expect(res.body.user).not.toHaveProperty('password')
    expect(res.body.accessToken).toBeTypeOf('string')
    expect(res.body.refreshToken).toBeTypeOf('string')
  })

  it('returns 409 when the username is already taken', async () => {
    const res = await request(app).post('/auth/register').send(testUser)

    expect(res.status).toBe(409)
    expect(res.body.error).toBe('Username or email already taken')
  })

  it('returns 400 for invalid data', async () => {
    const res = await request(app)
      .post('/auth/register')
      .send({ username: 'x', email: 'not-an-email', password: '1', name: 'A' })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Validation failed')
  })
})

describe('POST /auth/login (integration)', () => {
  it('returns 401 for a wrong password', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ username: testUser.username, password: 'wrong-password' })

    expect(res.status).toBe(401)
    expect(res.body.error).toBe('Invalid credentials')
  })
})

describe('Login and token rotation (integration)', () => {
  it('returns 200 with a token pair for correct credentials', async () => {
    const res = await request(app)
      .post('/auth/login')
      .send({ username: testUser.username, password: testUser.password })

    expect(res.status).toBe(200)
    expect(res.body.accessToken).toBeTypeOf('string')
    expect(res.body.refreshToken).toBeTypeOf('string')
  })

  it('rotates the refresh token: the old one stops working', async () => {
    const login = await request(app)
      .post('/auth/login')
      .send({ username: testUser.username, password: testUser.password })
    const oldRefreshToken = login.body.refreshToken

    const first = await request(app).post('/auth/refresh').send({ refreshToken: oldRefreshToken })
    expect(first.status).toBe(200)
    expect(first.body.refreshToken).not.toBe(oldRefreshToken)

    const second = await request(app).post('/auth/refresh').send({ refreshToken: oldRefreshToken })
    expect(second.status).toBe(401)
  })
})

describe('GET /auth/me (integration)', () => {
  it('returns 401 when the user from a valid token no longer exists', async () => {
    const { accessToken } = createTokens(999999)
    const res = await request(app).get('/auth/me').set('Authorization', `Bearer ${accessToken}`)

    expect(res.status).toBe(401)
    expect(res.body.error).toBe('User not found')
  })
  it('returns 401 without an access token', async () => {
    const res = await request(app).get('/auth/me')

    expect(res.status).toBe(401)
  })
})