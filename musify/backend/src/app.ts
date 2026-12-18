import express from 'express'
import cors from 'cors'
import helmet from 'helmet'
import { randomUUID } from 'node:crypto'
import { ZodError } from 'zod'
import { Prisma } from '@prisma/client'
import { config } from './config.js'
import { prisma } from './db.js'
import { limiter, redis } from './lib/infrastructure.js'
import { asyncRoute, HttpError } from './lib/http.js'
import { authRouter } from './routes/auth.js'
import { searchRouter } from './routes/search.js'
import { libraryRouter } from './routes/library.js'
import { playlistsRouter } from './routes/playlists.js'
import { recommendationsRouter } from './routes/recommendations.js'
import { audioRouter } from './routes/audio.js'
import { lyricsRouter } from './routes/lyrics.js'

export const app = express()
app.disable('x-powered-by')
app.set('trust proxy', config.trustProxy)
app.use(helmet())
app.use((req, res, next) => {
  res.locals.requestId = randomUUID()
  res.setHeader('X-Request-ID', res.locals.requestId)
  const start = Date.now()
  res.on('finish', () => {
    if (process.env.NODE_ENV !== 'test') console.log(JSON.stringify({ event: 'request', requestId: res.locals.requestId, method: req.method, path: req.path, status: res.statusCode, durationMs: Date.now() - start }))
  })
  next()
})
const allowedOrigin = (origin: string) => origin === config.frontendOrigin || (!config.production && /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?$/.test(origin))
app.use(cors({ credentials: true, origin: (origin, cb) => cb(null, !origin || allowedOrigin(origin)) }))
app.use(express.json({ limit: '256kb' }))
app.use('/api', (req, res, next) => {
  res.setHeader('Cache-Control', 'no-store')
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) {
    if (req.get('X-Musify-Request') !== '1' || (req.get('Origin') && !allowedOrigin(req.get('Origin')!))) return next(new HttpError(403, 'Request origin could not be verified'))
  }
  next()
})
app.get('/health', (_req, res) => { res.json({ ok: true }) })
app.get('/ready', asyncRoute(async (_req, res) => {
  await prisma.$queryRaw`SELECT 1 FROM "Session" LIMIT 1`
  if (redis) await redis.ping()
  res.json({ ok: true, database: true })
}))
app.use('/api', limiter('api', 300))
app.use('/api/auth', (req, res, next) => {
  if (['POST', 'DELETE'].includes(req.method)) return authLimit(req, res, next)
  next()
}, authRouter)
const authLimit = limiter('auth', 20, 15 * 60000)
const writeLimit = limiter('write', 180)
app.use('/api', (req, res, next) => {
  if (!['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return writeLimit(req, res, next)
  next()
})
app.use('/api/search', limiter('search', 90), searchRouter)
app.use('/api/audio', limiter('audio', 60), audioRouter)
app.use('/api/lyrics', limiter('lyrics', 60), lyricsRouter)
app.use('/api/library', libraryRouter)
app.use('/api/playlists', playlistsRouter)
app.use('/api/recommendations', limiter('recommendations', 30), recommendationsRouter)
app.use((_req, _res, next) => next(new HttpError(404, 'Endpoint not found')))
app.use((err: unknown, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  let status = 500
  let error = 'Service unavailable. Please try again.'
  if (err instanceof HttpError) { status = err.status; error = err.message }
  else if (err instanceof ZodError) { status = 400; error = err.issues.map(x => x.path.join('.') + ': ' + x.message).join('; ') }
  else if (err instanceof Prisma.PrismaClientKnownRequestError) {
    status = err.code === 'P2002' ? 409 : err.code === 'P2025' ? 404 : 503
    error = status === 409 ? 'That account or item already exists' : status === 404 ? 'Item not found' : 'Database unavailable. Changes remain saved locally.'
  } else if (err instanceof Prisma.PrismaClientInitializationError) { status = 503; error = 'Database unavailable. Try again shortly.' }
  else if (err && typeof err === 'object' && 'status' in err && (err.status === 400 || err.status === 413)) { status = err.status; error = status === 413 ? 'Request is too large' : 'Invalid JSON request' }
  if (status >= 500) console.error(JSON.stringify({ event: 'request_error', requestId: res.locals.requestId, type: err instanceof Error ? err.name : 'UnknownError' }))
  res.status(status).json({ error, requestId: res.locals.requestId })
})

