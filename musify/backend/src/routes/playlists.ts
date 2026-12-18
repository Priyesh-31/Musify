import { Router } from 'express'
import { z } from 'zod'
import { Prisma } from '@prisma/client'
import { prisma } from '../db.js'
import { authenticate } from '../lib/auth.js'
import { asyncRoute, HttpError, pagination, playlistSchema, trackSchema } from '../lib/http.js'
import { upsertTrack, storedTrackId, trackDto } from '../lib/tracks.js'

export const playlistsRouter = Router()
playlistsRouter.use(authenticate)
playlistsRouter.get('/', asyncRoute(async (req, res) => {
  const { limit, offset } = pagination.parse(req.query)
  const rows = await prisma.playlist.findMany({ where: { userId: res.locals.user.id }, orderBy: [{ updatedAt: 'desc' }, { id: 'asc' }], include: { _count: { select: { tracks: true } } }, skip: offset, take: limit })
  res.json({ playlists: rows.map(({ _count, ...p }) => ({ ...p, trackCount: _count.tracks })), nextOffset: rows.length === limit ? offset + limit : null })
}))
playlistsRouter.get('/:id', asyncRoute(async (req, res) => {
  const { limit, offset } = pagination.parse(req.query)
  const playlist = await prisma.playlist.findFirst({ where: { id: req.params.id, userId: res.locals.user.id }, include: { _count: { select: { tracks: true } }, tracks: { orderBy: { position: 'asc' }, skip: offset, take: limit, include: { track: true } } } })
  if (!playlist) throw new HttpError(404, 'Playlist not found')
  res.json({ playlist: { ...playlist, tracks: playlist.tracks.map(x => trackDto(x.track)), trackCount: playlist._count.tracks }, nextOffset: offset + limit < playlist._count.tracks ? offset + limit : null })
}))
playlistsRouter.post('/', asyncRoute(async (req, res) => {
  const { id, ...data } = playlistSchema.extend({ id: z.string().uuid() }).parse(req.body)
  let playlist
  try {
    playlist = await prisma.playlist.create({ data: { ...data, id, userId: res.locals.user.id } })
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error
    playlist = await prisma.playlist.findFirst({ where: { id, userId: res.locals.user.id } })
    if (!playlist) throw new HttpError(409, 'Playlist ID is already in use')
  }
  res.status(201).json({ playlist })
}))
playlistsRouter.patch('/:id', asyncRoute(async (req, res) => {
  const data = playlistSchema.partial().parse(req.body)
  const result = await prisma.playlist.updateMany({ where: { id: req.params.id, userId: res.locals.user.id }, data: { ...data, revision: { increment: 1 } } })
  if (!result.count) throw new HttpError(404, 'Playlist not found')
  res.json({ ok: true })
}))
playlistsRouter.delete('/:id', asyncRoute(async (req, res) => {
  await prisma.playlist.deleteMany({ where: { id: req.params.id, userId: res.locals.user.id } })
  res.json({ ok: true })
}))
// Lock the parent row so concurrent API instances cannot assign the same position.
async function mutate(id: string, userId: string, fn: (tx: Prisma.TransactionClient) => Promise<void>) {
  await prisma.$transaction(async tx => {
    const rows = await tx.$queryRaw<{ id: string }[]>`SELECT id FROM "Playlist" WHERE id = ${id} AND "userId" = ${userId} FOR UPDATE`
    if (!rows.length) throw new HttpError(404, 'Playlist not found')
    await fn(tx)
    await tx.playlist.update({ where: { id }, data: { revision: { increment: 1 }, updatedAt: new Date() } })
  })
}
playlistsRouter.post('/:id/tracks', asyncRoute(async (req, res) => {
  const { track } = z.object({ track: trackSchema }).parse(req.body)
  await mutate(req.params.id, res.locals.user.id, async tx => {
    const trackId = storedTrackId(res.locals.user.id, track.id)
    const existing = await tx.playlistTrack.findUnique({ where: { playlistId_trackId: { playlistId: req.params.id, trackId } } })
    if (existing) return
    await upsertTrack(track, res.locals.user.id, tx)
    const last = await tx.playlistTrack.aggregate({ where: { playlistId: req.params.id }, _max: { position: true } })
    await tx.playlistTrack.create({ data: { playlistId: req.params.id, trackId, position: (last._max.position ?? -1) + 1 } })
  })
  res.status(201).json({ ok: true })
}))
playlistsRouter.delete('/:id/tracks/:trackId', asyncRoute(async (req, res) => {
  await mutate(req.params.id, res.locals.user.id, async tx => {
    await tx.playlistTrack.deleteMany({ where: { playlistId: req.params.id, trackId: storedTrackId(res.locals.user.id, req.params.trackId) } })
  })
  res.json({ ok: true })
}))
playlistsRouter.put('/:id/order', asyncRoute(async (req, res) => {
  const input = z.object({ trackIds: z.array(z.string().min(1).max(160)).max(5000) }).parse(req.body)
  const trackIds = input.trackIds.map(id => storedTrackId(res.locals.user.id, id))
  await mutate(req.params.id, res.locals.user.id, async tx => {
    const existing = await tx.playlistTrack.findMany({ where: { playlistId: req.params.id } })
    const ids = new Set(existing.map(x => x.trackId))
    if (new Set(trackIds).size !== trackIds.length || trackIds.length !== ids.size || trackIds.some(id => !ids.has(id))) throw new HttpError(409, 'Playlist changed. Refresh it before reordering.')
    const order = JSON.stringify(trackIds.map((trackId, position) => ({ trackId, position })))
    await tx.$executeRaw`UPDATE "PlaylistTrack" AS pt SET position = -ord.position - 1
      FROM jsonb_to_recordset(${order}::jsonb) AS ord("trackId" text, position integer)
      WHERE pt."playlistId" = ${req.params.id} AND pt."trackId" = ord."trackId"`
    await tx.$executeRaw`UPDATE "PlaylistTrack" SET position = -position - 1 WHERE "playlistId" = ${req.params.id}`
  })
  res.json({ ok: true })
}))
