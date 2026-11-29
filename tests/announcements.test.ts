import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import { readdirSync } from 'node:fs'
import { v2 as cloudinary } from 'cloudinary'
import app from '../app.ts'
import prisma from '../prisma/client.ts'

// Replace the real Cloudinary SDK: no network, no real uploads.
// Our own src/cloudinary.ts still runs for real (including temp file removal).
vi.mock('cloudinary', () => ({
  v2: {
    config: vi.fn(),
    uploader: {
      upload: vi.fn(async () => ({
        secure_url: 'https://res.cloudinary.com/demo/image/upload/v1/announcements/test-photo.jpg',
      })),
    },
  },
}))

const MOCK_IMAGE_URL = 'https://res.cloudinary.com/demo/image/upload/v1/announcements/test-photo.jpg'

// Temp files in uploads/ (the folder itself is kept with .gitkeep)
const tempFiles = () => readdirSync('uploads').filter((name) => name !== '.gitkeep')

const stamp = Date.now()
const testUser = {
  username: `annt_${stamp}`,
  email: `annt_${stamp}@example.com`,
  password: 'secret123',
  name: 'Announcements Tester',
}
let accessToken = ''

beforeAll(async () => {
  const res = await request(app).post('/auth/register').send(testUser)
  accessToken = res.body.accessToken
})

beforeEach(() => {
  vi.clearAllMocks()
})

// Clean up: remove only this file's user (announcements are deleted by cascade)
afterAll(async () => {
  await prisma.user.deleteMany({ where: { username: testUser.username } })
  await prisma.$disconnect()
})

describe('POST /announcements (integration)', () => {
  it('creates an announcement with a photo and removes the temp file', async () => {
    const before = tempFiles().length

    const res = await request(app)
      .post('/announcements')
      .set('Authorization', `Bearer ${accessToken}`)
      .field('title', 'Bike with photo')
      .field('description', 'Mountain bike in great condition')
      .field('price', '8500')
      .field('category', 'sale')
      .attach('image', Buffer.from('fake image content'), {
        filename: 'photo.png',
        contentType: 'image/png',
      })

    expect(res.status).toBe(201)
    expect(res.body.imageUrl).toBe(MOCK_IMAGE_URL)
    expect(res.body.price).toBe(8500)
    expect(cloudinary.uploader.upload).toHaveBeenCalledTimes(1)
    expect(tempFiles().length).toBe(before)
  })

  it('creates an announcement without a photo (imageUrl is null)', async () => {
    const res = await request(app)
      .post('/announcements')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({
        title: 'No photo here',
        description: 'Created without any image',
        price: 100,
        category: 'other',
      })

    expect(res.status).toBe(201)
    expect(res.body.imageUrl).toBeNull()
    expect(cloudinary.uploader.upload).not.toHaveBeenCalled()
  })

  it('rejects a file that is not an image with 400', async () => {
    const res = await request(app)
      .post('/announcements')
      .set('Authorization', `Bearer ${accessToken}`)
      .field('title', 'Wrong file type')
      .field('description', 'This file is not an image')
      .field('price', '1')
      .field('category', 'other')
      .attach('image', Buffer.from('plain text'), {
        filename: 'notes.txt',
        contentType: 'text/plain',
      })

    expect(res.status).toBe(400)
    expect(res.body.error).toBe('Only image files are allowed')
    expect(cloudinary.uploader.upload).not.toHaveBeenCalled()
  })

  it('returns 401 without an access token', async () => {
    const res = await request(app).post('/announcements').send({
      title: 'Not allowed',
      description: 'No token was sent',
      price: 1,
      category: 'other',
    })

    expect(res.status).toBe(401)
    expect(cloudinary.uploader.upload).not.toHaveBeenCalled()
  })
})