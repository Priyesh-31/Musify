import { Router } from 'express'
import { prisma } from '../db.js'
import { authenticate } from '../lib/auth.js'
import { asyncRoute } from '../lib/http.js'
import { searchItunes } from '../lib/itunes.js'
export const recommendationsRouter = Router()
recommendationsRouter.use(authenticate)
recommendationsRouter.get('/', asyncRoute(async (_req, res) => {
  const likes = await prisma.userLike.findMany({ where: { userId: res.locals.user.id }, include: { track: true }, take: 10, orderBy: { createdAt: 'desc' } })
  const seed = likes[0]?.track.genre || likes[0]?.track.artist || 'pop hits'
  const tracks = await searchItunes(seed, 30)
  res.json({ reason: likes.length ? 'Because you like ' + seed : 'Popular tracks to get you started', tracks: tracks.filter(t => !likes.some(l => (l.track.externalId || l.trackId) === String(t.id))).slice(0, 20) })
}))
