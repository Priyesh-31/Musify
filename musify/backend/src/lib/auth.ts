import { randomBytes, createHash, scrypt as scryptCallback, timingSafeEqual } from 'node:crypto'
import { promisify } from 'node:util'
import type { Request, Response, RequestHandler } from 'express'
import { prisma } from '../db.js'
import { config } from '../config.js'
import { HttpError } from './http.js'

const scrypt = promisify(scryptCallback)
export const cookieName = 'musify_session'
const cookieOptions = { httpOnly: true, secure: config.production, sameSite: 'lax' as const, path: '/' }
export const digest = (token: string) => createHash('sha256').update(token).digest('hex')
export async function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex')
  return salt + ':' + (await scrypt(password, salt, 64) as Buffer).toString('hex')
}
export async function verifyPassword(password: string, stored: string) {
  const [salt, hash] = stored.split(':')
  const actual = await scrypt(password, salt, 64) as Buffer
  const expected = Buffer.from(hash, 'hex')
  return actual.length === expected.length && timingSafeEqual(actual, expected)
}
export function sessionToken(req: Request) {
  const raw = req.headers.cookie?.split(';').map(v => v.trim()).find(v => v.startsWith(cookieName + '='))?.slice(cookieName.length + 1)
  return raw && /^[a-f0-9]{64}$/.test(raw) ? raw : null
}
export const authenticate: RequestHandler = (req, res, next) => {
  currentUser(req).then(user => { res.locals.user = user; next() }).catch(next)
}
export async function currentUser(req: Request) {
  const token = sessionToken(req)
  if (!token) throw new HttpError(401, 'Sign in to sync your library')
  const session = await prisma.session.findUnique({ where: { tokenHash: digest(token) }, include: { user: true } })
  if (!session || session.expiresAt <= new Date()) throw new HttpError(401, 'Your session expired. Please sign in again.')
  const expectedUser = req.get('X-Musify-Account')
  if (expectedUser && expectedUser !== session.user.id) throw new HttpError(401, 'Account changed in another tab. Sign in again before syncing.')
  return { id: session.user.id, email: session.user.email, name: session.user.name }
}
export async function createSession(userId: string, res: Response) {
  const token = randomBytes(32).toString('hex')
  const maxAge = 7 * 24 * 60 * 60 * 1000
  await prisma.session.deleteMany({ where: { userId, expiresAt: { lt: new Date() } } })
  await prisma.session.create({ data: { tokenHash: digest(token), userId, expiresAt: new Date(Date.now() + maxAge) } })
  res.cookie(cookieName, token, { ...cookieOptions, maxAge })
}
export function clearSession(res: Response) { res.clearCookie(cookieName, cookieOptions) }

