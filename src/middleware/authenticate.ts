import type { Request, Response, NextFunction } from 'express'
import jwt from 'jsonwebtoken'
import createHttpError from 'http-errors'
import prisma from '../../prisma/client.ts'

// Add the user field to Express Request
declare global {
  namespace Express {
    interface Request {
      user?: { sub: number }
    }
  }
}

export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  // 1. Is there an "Authorization: Bearer <token>" header?
  const header = req.headers.authorization
  if (!header || !header.startsWith('Bearer ')) {
    throw createHttpError(401, 'Authorization header missing or invalid')
  }

  // 2. Strip the "Bearer " prefix
  const token = header.slice('Bearer '.length)

  const secret = process.env.JWT_SECRET
  if (!secret) throw new Error('JWT_SECRET is not set in .env')

  // 3. Verify signature and expiry
  let payload: string | jwt.JwtPayload
  try {
    payload = jwt.verify(token, secret)
  } catch {
    throw createHttpError(401, 'Invalid or expired token')
  }

  // 4. Make sure it is an access token
  if (typeof payload === 'string' || payload.type !== 'access' || !payload.sub) {
    throw createHttpError(401, 'Invalid or expired token')
  }

  // 5. The user may have been deleted while the token is still valid
  const userId = Number(payload.sub)
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true },
  })
  if (!user) {
    throw createHttpError(401, 'User not found')
  }

  // 6. Remember who is calling and continue
  req.user = { sub: userId }
  next()
}