import { Router } from 'express'
import { z } from 'zod'
import { asyncRoute } from '../lib/http.js'
import { getMp3Preview } from '../lib/audio.js'

export const audioRouter = Router()
audioRouter.get('/preview', asyncRoute(async (req, res) => {
  const { url } = z.object({ url: z.string().max(4096) }).parse(req.query)
  const audio = await getMp3Preview(url)
  res.set({ 'Content-Type': 'audio/mpeg', 'Accept-Ranges': 'bytes', 'Cache-Control': 'private, max-age=60', 'Cross-Origin-Resource-Policy': 'cross-origin' })
  const range = req.range(audio.length)
  if (range === -1) { res.set('Content-Range', `bytes */${audio.length}`).status(416).end(); return }
  if (range && range !== -2 && range.type === 'bytes' && range.length === 1) {
    const { start, end } = range[0]
    res.set('Content-Range', `bytes ${start}-${end}/${audio.length}`).status(206).send(audio.subarray(start, end + 1))
  } else res.send(audio)
}))
