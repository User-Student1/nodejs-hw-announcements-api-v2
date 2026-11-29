import { describe, it, expect, vi, beforeAll, beforeEach, afterAll } from 'vitest'
import request from 'supertest'
import { readdirSync } from 'node:fs'
import { v2 as cloudinary } from 'cloudinary'
import app from '../app.ts'
import prisma from '../prisma/client.ts'

// Replace the real Cloudinary SDK: no network, no real uploads or deletions.
// Each upload returns a new URL and public_id (photo-1, photo-2, ...).
// Our own src/cloudinary.ts still runs for real (including temp file removal).
vi.mock('cloudinary', () => {
  let uploads = 0
  return {
    v2: {
      config: vi.fn(),
      uploader: {
        upload: vi.fn(async () => {
          uploads += 1
          return {
            secure_url: `https://res.cloudinary.com/demo/image/upload/v1/announcements/photo-${uploads}.jpg`,
            public_id: `announcements/photo-${uploads}`,
          }
        }),
        destroy: vi.fn(async () => ({ result: 'ok' })),
      },
    },
  }
})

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

// Creates an announcement with a photo as multipart/form-data
function createWithPhoto() {
  return request(app)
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
}

// Reads the stored Cloudinary public_id straight from the database
async function storedPublicId(id: number) {
  const row = await prisma.announcement.findUnique({ where: { id }, select: { imagePublicId: true } })
  return row?.imagePublicId
}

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

    const res = await createWithPhoto()

    expect(res.status).toBe(201)
    expect(res.body.imageUrl).toMatch(/^https:\/\/res\.cloudinary\.com\/.+\.jpg$/)
    expect(res.body.price).toBe(8500)
    expect(res.body).not.toHaveProperty('imagePublicId')
    expect(await storedPublicId(res.body.id)).toMatch(/^announcements\/photo-\d+$/)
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

describe('Old photos are removed from Cloudinary (integration)', () => {
  it('PATCH with a new photo removes the replaced one', async () => {
    const created = await createWithPhoto()
    const id = created.body.id
    const oldPublicId = await storedPublicId(id)
    vi.clearAllMocks()

    const res = await request(app)
      .patch(`/announcements/${id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .attach('image', Buffer.from('new image content'), {
        filename: 'new-photo.png',
        contentType: 'image/png',
      })

    expect(res.status).toBe(200)
    expect(res.body.imageUrl).not.toBe(created.body.imageUrl)
    expect(cloudinary.uploader.destroy).toHaveBeenCalledTimes(1)
    expect(cloudinary.uploader.destroy).toHaveBeenCalledWith(oldPublicId)
  })

  it('PATCH with fields only keeps the photo', async () => {
    const created = await createWithPhoto()
    vi.clearAllMocks()

    const res = await request(app)
      .patch(`/announcements/${created.body.id}`)
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ price: 500 })

    expect(res.status).toBe(200)
    expect(res.body.imageUrl).toBe(created.body.imageUrl)
    expect(cloudinary.uploader.destroy).not.toHaveBeenCalled()
  })

  it('DELETE removes the photo from Cloudinary', async () => {
    const created = await createWithPhoto()
    const publicId = await storedPublicId(created.body.id)
    vi.clearAllMocks()

    const res = await request(app)
      .delete(`/announcements/${created.body.id}`)
      .set('Authorization', `Bearer ${accessToken}`)

    expect(res.status).toBe(204)
    expect(cloudinary.uploader.destroy).toHaveBeenCalledWith(publicId)
  })
})