import { Router } from 'express'
import { z } from 'zod'
import { prisma } from '../db.js'
import { upsertTrack, storedTrackId, trackDto } from '../lib/tracks.js'
import { authenticate } from '../lib/auth.js'
import { asyncRoute, pagination, trackSchema } from '../lib/http.js'

export const libraryRouter = Router()
libraryRouter.use(authenticate)
libraryRouter.get('/liked-ids', asyncRoute(async (req, res) => {
  const { cursor } = z.object({ cursor: z.string().max(400).optional() }).parse(req.query)
  const userId = res.locals.user.id as string
  const rows = await prisma.userLike.findMany({ where: { userId }, orderBy: { trackId: 'asc' },
    select: { trackId: true, track: { select: { externalId: true } } }, take: 1001,
    ...(cursor ? { cursor: { userId_trackId: { userId, trackId: cursor } }, skip: 1 } : {}),
  })
  const page = rows.slice(0, 1000)
  res.json({ ids: page.map(x => x.track.externalId || x.trackId), nextCursor: rows.length > 1000 ? page[page.length - 1].trackId : null })
}))
libraryRouter.get('/', asyncRoute(async (req, res) => {
  const { limit, offset } = pagination.parse(req.query)
  const userId = res.locals.user.id as string
  const [likes, recents] = await Promise.all([
    prisma.userLike.findMany({ where: { userId }, orderBy: [{ createdAt: 'desc' }, { trackId: 'asc' }], include: { track: true }, skip: offset, take: limit }),
    prisma.userRecent.findMany({ where: { userId }, orderBy: [{ playedAt: 'desc' }, { id: 'asc' }], include: { track: true }, skip: offset, take: limit }),
  ])
  res.json({ likes: likes.map(x => trackDto(x.track)), recents: recents.map(x => ({ ...trackDto(x.track), eventId: x.eventId || x.id, playedAt: x.playedAt })), nextOffset: Math.max(likes.length, recents.length) === limit ? offset + limit : null })
}))
libraryRouter.post('/likes', asyncRoute(async (req, res) => {
  const { track } = z.object({ track: trackSchema }).parse(req.body)
  const userId = res.locals.user.id as string
  const saved = await upsertTrack(track, userId)
  await prisma.userLike.upsert({ where: { userId_trackId: { userId, trackId: saved.id } }, create: { userId, trackId: saved.id }, update: {} })
  res.status(201).json({ ok: true })
}))
libraryRouter.delete('/likes/:trackId', asyncRoute(async (req, res) => {
  await prisma.userLike.deleteMany({ where: { userId: res.locals.user.id, trackId: storedTrackId(res.locals.user.id, req.params.trackId) } })
  res.json({ ok: true })
}))
libraryRouter.post('/recents', asyncRoute(async (req, res) => {
  const { track, eventId, playedAt } = z.object({ track: trackSchema, eventId: z.string().uuid(), playedAt: z.string().datetime() }).parse(req.body)
  const userId = res.locals.user.id as string
  const saved = await upsertTrack(track, userId)
  await prisma.userRecent.upsert({ where: { userId_eventId: { userId, eventId } }, create: { userId, eventId, trackId: saved.id, playedAt: new Date(Math.min(Date.parse(playedAt), Date.now())) }, update: {} })
  res.status(201).json({ ok: true })
}))
