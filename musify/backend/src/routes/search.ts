import { Router } from 'express'
import { z } from 'zod'
import { searchItunes } from '../lib/itunes.js'
import { asyncRoute } from '../lib/http.js'
const querySchema = z.object({
  q: z.string().trim().min(1).max(200),
  limit: z.coerce.number().int().min(1).max(50).default(20),
  country: z.enum(['IN', 'US', 'GB']).default('IN'),
  explicit: z.enum(['true', 'false']).default('false').transform(v => v === 'true'),
})
export const searchRouter = Router()
searchRouter.get('/', asyncRoute(async (req, res) => {
  const { q, limit, country, explicit } = querySchema.parse(req.query)
  const tracks = await searchItunes(q, limit, country, explicit)
  res.json({ tracks })
}))
searchRouter.get('/charts', asyncRoute(async (req, res) => {
  const { genre, limit } = z.object({ genre: z.string().max(80).default('pop'), limit: z.coerce.number().int().min(1).max(50).default(25) }).parse(req.query)
  res.json({ tracks: await searchItunes(genre + ' hits ' + new Date().getFullYear(), limit) })
}))
