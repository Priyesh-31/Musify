import { Router } from 'express'
import { z } from 'zod'
import { asyncRoute } from '../lib/http.js'
import { getLyrics, LyricsBusyError } from '../lib/lyrics.js'

const querySchema = z.object({
  title: z.string().trim().min(1).max(300), artist: z.string().trim().min(1).max(300),
  album: z.string().trim().max(300).default(''), duration: z.coerce.number().int().min(0).max(86400).default(0),
})
export const lyricsRouter = Router()
lyricsRouter.get('/', asyncRoute(async (req, res) => {
  const query = querySchema.parse(req.query)
  try { res.json({ lyrics: await getLyrics(query) }) }
  catch (error) {
    if (error instanceof LyricsBusyError) res.setHeader('Retry-After', String(error.retryAfter))
    throw error
  }
}))
