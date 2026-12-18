import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db.js'
import { asyncRoute, HttpError } from '../lib/http.js'
import { authenticate, clearSession, createSession, currentUser, digest, hashPassword, sessionToken, verifyPassword } from '../lib/auth.js'

const credentials = z.object({ email: z.string().trim().email().max(254).transform(v => v.toLowerCase()), password: z.string().min(12).max(128) })
export const authRouter = Router()
authRouter.post('/register', asyncRoute(async (req, res) => {
  const input = credentials.extend({ name: z.string().trim().min(1).max(80) }).parse(req.body)
  const passwordHash = await hashPassword(input.password)
  const user = await prisma.user.create({ data: { email: input.email, name: input.name, passwordHash }, select: { id: true, name: true, email: true } })
  await createSession(user.id, res)
  res.status(201).json({ user })
}))
authRouter.post('/login', asyncRoute(async (req, res) => {
  const input = credentials.parse(req.body)
  const user = await prisma.user.findUnique({ where: { email: input.email } })
  const fallbackHash = '0'.repeat(32) + ':' + '0'.repeat(128)
  const valid = await verifyPassword(input.password, user?.passwordHash || fallbackHash)
  if (!valid || !user) throw new HttpError(401, 'Email or password is incorrect')
  const previous = sessionToken(req)
  if (previous) await prisma.session.deleteMany({ where: { tokenHash: digest(previous) } })
  await createSession(user.id, res)
  res.json({ user: { id: user.id, email: user.email, name: user.name } })
}))
authRouter.get('/me', asyncRoute(async (req, res) => { res.json({ user: await currentUser(req) }) }))
authRouter.post('/logout', asyncRoute(async (req, res) => {
  const token = sessionToken(req)
  if (token) await prisma.session.deleteMany({ where: { tokenHash: digest(token) } })
  clearSession(res)
  res.json({ ok: true })
}))
authRouter.delete('/account', authenticate, asyncRoute(async (req, res) => {
  const { password } = z.object({ password: z.string().min(1).max(128) }).parse(req.body)
  const user = await prisma.user.findUniqueOrThrow({ where: { id: res.locals.user.id } })
  if (!user.passwordHash || !await verifyPassword(password, user.passwordHash)) throw new HttpError(401, 'Password is incorrect')
  await prisma.$transaction([
    prisma.user.delete({ where: { id: user.id } }),
    prisma.trackCache.deleteMany({ where: { id: { startsWith: user.id + ':' } } }),
  ])
  clearSession(res)
  res.json({ ok: true })
}))
// Paginated export avoids constructing an unbounded response on the server.
authRouter.get('/export', authenticate, asyncRoute(async (req, res) => {
  const { offset } = z.object({ offset: z.coerce.number().int().min(0).default(0) }).parse(req.query)
  const userId = res.locals.user.id as string
  const [likes, recents, playlists] = await Promise.all([
    prisma.userLike.findMany({ where: { userId }, include: { track: true }, orderBy: { trackId: 'asc' }, skip: offset, take: 100 }),
    prisma.userRecent.findMany({ where: { userId }, include: { track: true }, orderBy: { id: 'asc' }, skip: offset, take: 100 }),
    prisma.playlist.findMany({ where: { userId }, orderBy: { id: 'asc' }, skip: offset, take: 100 }),
  ])
  res.json({ user: res.locals.user, likes, recents, playlists, nextOffset: Math.max(likes.length, recents.length, playlists.length) === 100 ? offset + 100 : null })
}))

