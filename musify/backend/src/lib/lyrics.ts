import { z } from 'zod'
import { cached } from './infrastructure.js'
import { HttpError } from './http.js'

export interface LyricsQuery { title: string; artist: string; album: string; duration: number }
const recordSchema = z.object({
  id: z.number().int().positive(), trackName: z.string().max(500), artistName: z.string().max(500), albumName: z.string().max(500),
  duration: z.number().finite().nonnegative(), instrumental: z.boolean(),
  plainLyrics: z.string().max(100000).nullable(), syncedLyrics: z.string().max(150000).nullable(),
})
type LyricsRecord = z.infer<typeof recordSchema>
const identity = (text: string) => text.normalize('NFKC').toLowerCase().replace(/[\p{P}\p{S}\s]+/gu, '')
const hasDuration = (q: LyricsQuery) => q.duration >= 1 && q.duration <= 3600
const matches = (r: LyricsRecord, q: LyricsQuery) => identity(r.trackName) === identity(q.title) && identity(r.artistName) === identity(q.artist)
  && (!hasDuration(q) || Math.abs(r.duration - q.duration) <= 2)
export class LyricsBusyError extends HttpError {
  constructor(public retryAfter: number) { super(503, 'Lyrics provider is busy. Please try again shortly.') }
}

let requestTail = Promise.resolve()
let queued = 0, nextRequestAt = 0, blockedUntil = 0
// One upstream request at a time, a bounded waiting list, and a delay between requests.
// Identical lookups share their promise; successes and misses use the shared cache.
async function providerRequest(path: string, params: URLSearchParams): Promise<unknown> {
  if (Date.now() < blockedUntil) throw new LyricsBusyError(Math.ceil((blockedUntil - Date.now()) / 1000))
  if (queued >= 8) throw new LyricsBusyError(2)
  const arrived = Date.now()
  queued++
  const previous = requestTail
  let release!: () => void
  requestTail = new Promise<void>(resolve => { release = resolve })
  await previous
  try {
    if (Date.now() < blockedUntil) throw new LyricsBusyError(Math.ceil((blockedUntil - Date.now()) / 1000))
    if (Date.now() - arrived > 2000) throw new LyricsBusyError(2)
    if (nextRequestAt > Date.now()) await new Promise(resolve => setTimeout(resolve, nextRequestAt - Date.now()))
    const response = await fetch('https://lrclib.net/api/' + path + '?' + params, {
      headers: { 'User-Agent': 'Musify/1.0.0 (https://github.com/Priyesh-31/Musify)', Accept: 'application/json' },
      signal: AbortSignal.timeout(5000), redirect: 'error',
    })
    if (response.status === 429 || response.status === 503) {
      const header = response.headers.get('Retry-After')
      const seconds = header && /^\d+$/.test(header) ? Number(header) : header ? (Date.parse(header) - Date.now()) / 1000 : 60
      const delay = (Number.isFinite(seconds) ? Math.max(1, seconds) : 60) * 1000
      blockedUntil = Date.now() + delay + Math.random() * delay * .2
      throw new LyricsBusyError(Math.ceil((blockedUntil - Date.now()) / 1000))
    }
    if (response.status === 404) return null
    if (!response.ok || !response.headers.get('content-type')?.includes('application/json')) throw new Error('Invalid provider response')
    const reader = response.body?.getReader()
    if (!reader) throw new Error('Empty provider response')
    const chunks: Uint8Array[] = []
    let bytes = 0
    try {
      while (true) {
        const { done, value } = await reader.read()
        if (done) break
        bytes += value.byteLength
        if (bytes > 2 * 1024 * 1024) throw new Error('Provider response too large')
        chunks.push(value)
      }
    } finally { await reader.cancel() }
    return JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown
  } catch (error) {
    if (error instanceof LyricsBusyError) throw error
    throw new HttpError(502, 'Lyrics could not be loaded. Please try again.')
  } finally {
    nextRequestAt = Date.now() + 250
    queued--; release()
  }
}

async function findLyrics(q: LyricsQuery) {
  const params = new URLSearchParams({ track_name: q.title, artist_name: q.artist })
  if (q.album) params.set('album_name', q.album)
  if (hasDuration(q)) params.set('duration', String(q.duration))
  const exact = await providerRequest('get', params)
  let match: LyricsRecord | undefined
  if (exact !== null) {
    const parsed = recordSchema.safeParse(exact)
    if (!parsed.success) throw new HttpError(502, 'Lyrics provider returned an invalid response. Please retry.')
    if (matches(parsed.data, q)) match = parsed.data
  }
  if (!match) {
    // Different releases may have different album names. Keep title, artist and
    // duration checks so a cover or a different recording is never selected blindly.
    const response = await providerRequest('search', new URLSearchParams({ track_name: q.title, artist_name: q.artist }))
    const parsed = z.array(recordSchema).max(20).safeParse(response)
    if (!parsed.success) throw new HttpError(502, 'Lyrics provider returned an invalid response. Please retry.')
    match = parsed.data.filter(r => matches(r, q)).sort((a, b) => Number(identity(b.albumName) === identity(q.album)) - Number(identity(a.albumName) === identity(q.album)) || Number(!!b.syncedLyrics) - Number(!!a.syncedLyrics))[0]
  }
  if (!match || (!match.instrumental && !match.plainLyrics?.trim() && !match.syncedLyrics?.trim())) return null
  return { id: match.id, title: match.trackName, artist: match.artistName, album: match.albumName, duration: match.duration,
    instrumental: match.instrumental, plainLyrics: match.plainLyrics, syncedLyrics: match.syncedLyrics, source: 'LRCLIB' as const }
}
const pending = new Map<string, ReturnType<typeof findLyrics>>()
export function getLyrics(query: LyricsQuery) {
  const key = 'lyrics-v1:' + JSON.stringify([query.title.toLowerCase(), query.artist.toLowerCase(), query.album.toLowerCase(), query.duration])
  const existing = pending.get(key)
  if (existing) return existing
  const promise = cached(key, () => findLyrics(query)).finally(() => pending.delete(key))
  pending.set(key, promise)
  return promise
}
