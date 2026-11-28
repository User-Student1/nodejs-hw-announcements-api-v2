import type { Request, Response, NextFunction } from 'express'
import multer from 'multer'
import path from 'node:path'
import { unlink } from 'node:fs/promises'
import { randomUUID } from 'node:crypto'
import createHttpError from 'http-errors'

const MAX_FILE_SIZE = 5 * 1024 * 1024 // 5 MB

// Save files temporarily to uploads/ under a random name
const storage = multer.diskStorage({
  destination: 'uploads/',
  filename: (_req, file, cb) => {
    cb(null, `${randomUUID()}${path.extname(file.originalname).toLowerCase()}`)
  },
})

const upload = multer({
  storage,
  limits: { fileSize: MAX_FILE_SIZE },
  // Accept images only
  fileFilter: (_req, file, cb) => {
    if (file.mimetype.startsWith('image/')) {
      cb(null, true)
    } else {
      cb(createHttpError(400, 'Only image files are allowed'))
    }
  },
})

// Accepts one optional file in the "image" field
export function uploadImage(req: Request, res: Response, next: NextFunction) {
  upload.single('image')(req, res, (err?: unknown) => {
    if (err instanceof multer.MulterError) {
      next(createHttpError(400, err.message))
      return
    }
    if (err) {
      next(err)
      return
    }
    // Safety net: remove the temp file when the response ends,
    // even if validation or ownership check stopped the request
    if (req.file) {
      const tempPath = req.file.path
      res.on('finish', () => {
        unlink(tempPath).catch(() => {})
      })
    }
    next()
  })
}