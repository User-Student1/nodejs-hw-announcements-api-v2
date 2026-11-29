import { describe, it, expect, afterAll } from 'vitest'
import request from 'supertest'
import app from '../app.ts'
import prisma from '../prisma/client.ts'

afterAll(async () => {
  await prisma.$disconnect()
})

describe('Helmet security headers', () => {
  it('adds secure headers and hides X-Powered-By', async () => {
    const res = await request(app).get('/announcements?page=99')

    expect(res.headers['x-content-type-options']).toBe('nosniff')
    expect(res.headers['x-frame-options']).toBe('SAMEORIGIN')
    expect(res.headers['content-security-policy']).toBeDefined()
    expect(res.headers['strict-transport-security']).toBeDefined()
    expect(res.headers['x-powered-by']).toBeUndefined()
  })
})

describe('CORS', () => {
  it('allows an origin listed in ALLOWED_ORIGINS', async () => {
    const res = await request(app)
      .get('/announcements?page=99')
      .set('Origin', 'http://localhost:5173')

    expect(res.status).toBe(200)
    expect(res.headers['access-control-allow-origin']).toBe('http://localhost:5173')
  })

  it('rejects an origin that is not allowed with 403', async () => {
    const res = await request(app)
      .get('/announcements?page=99')
      .set('Origin', 'https://evil.example')

    expect(res.status).toBe(403)
    expect(res.body.error).toBe('Not allowed by CORS')
  })

  it('allows requests without Origin (Postman, REST Client)', async () => {
    const res = await request(app).get('/announcements?page=99')

    expect(res.status).toBe(200)
    expect(res.headers['access-control-allow-origin']).toBeUndefined()
  })
})