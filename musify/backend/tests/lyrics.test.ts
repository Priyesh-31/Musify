import request from 'supertest'
import { afterEach, expect, it, vi } from 'vitest'
import { app } from '../src/app.js'

const query = (title: string) => ({ title, artist: 'Demo Artist', album: 'Demo Album', duration: 195 })
const record = (title: string) => ({ id: 42, trackName: title, artistName: 'Demo Artist', albumName: 'Demo Album', duration: 195, instrumental: false,
  plainLyrics: 'Original demo words', syncedLyrics: '[00:01.00]Original demo words' })
afterEach(() => vi.unstubAllGlobals())

it('validates lyric metadata before contacting the provider', async () => {
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
  for (const value of [{ title: '', artist: 'A' }, { title: 'Song' }, { ...query('Song'), duration: -1 }, { ...query('Song'), title: 'x'.repeat(301) }]) {
    await request(app).get('/api/lyrics').query(value).expect(400)
  }
  expect(fetch).not.toHaveBeenCalled()
})
it('uses full song metadata, identifies the client, deduplicates requests and caches lyrics', async () => {
  const fetch = vi.fn(async () => { await new Promise(resolve => setTimeout(resolve, 25)); return Response.json(record('Cached song')) })
  vi.stubGlobal('fetch', fetch)
  const responses = await Promise.all([request(app).get('/api/lyrics').query(query('Cached song')), request(app).get('/api/lyrics').query(query('Cached song'))])
  responses.forEach(response => { expect(response.status).toBe(200); expect(response.body.lyrics.title).toBe('Cached song') })
  await request(app).get('/api/lyrics').query(query('Cached song')).expect(200)
  expect(fetch).toHaveBeenCalledTimes(1)
  const [url, options] = vi.mocked(globalThis.fetch).mock.calls[0]
  expect(new URL(String(url)).searchParams.get('duration')).toBe('195')
  expect(options?.headers).toMatchObject({ 'User-Agent': expect.stringContaining('Musify/1.0.0') })
  expect(options?.signal).toBeInstanceOf(AbortSignal)
})
it('falls back across albums but rejects wrong artists and different recording lengths', async () => {
  const good = { ...record('Release match'), albumName: 'Another release' }
  const fetch = vi.fn().mockResolvedValueOnce(new Response('', { status: 404 })).mockResolvedValueOnce(Response.json([
    { ...good, artistName: 'Cover Artist' }, { ...good, duration: 240 }, good,
  ]))
  vi.stubGlobal('fetch', fetch)
  const response = await request(app).get('/api/lyrics').query(query('Release match')).expect(200)
  expect(response.body.lyrics.album).toBe('Another release')
  expect(response.body.lyrics.artist).toBe('Demo Artist')
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('returns a cached unavailable result when no recording matches', async () => {
  const fetch = vi.fn().mockResolvedValueOnce(Response.json({ ...record('Missing song'), artistName: 'Different Artist' })).mockResolvedValueOnce(Response.json([]))
  vi.stubGlobal('fetch', fetch)
  expect((await request(app).get('/api/lyrics').query(query('Missing song')).expect(200)).body.lyrics).toBeNull()
  await request(app).get('/api/lyrics').query(query('Missing song')).expect(200)
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('preserves instrumental recordings as distinct from missing lyrics', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(Response.json({ ...record('Instrumental'), instrumental: true, plainLyrics: null, syncedLyrics: null })))
  const response = await request(app).get('/api/lyrics').query(query('Instrumental')).expect(200)
  expect(response.body.lyrics.instrumental).toBe(true)
})
it('reports timeout and invalid provider data as errors without caching a false miss', async () => {
  const fetch = vi.fn().mockRejectedValueOnce(new DOMException('Timed out', 'TimeoutError')).mockResolvedValueOnce(Response.json({ unexpected: true })).mockResolvedValueOnce(Response.json(record('Retry song')))
  vi.stubGlobal('fetch', fetch)
  await request(app).get('/api/lyrics').query(query('Retry song')).expect(502)
  await request(app).get('/api/lyrics').query(query('Retry song')).expect(502)
  await request(app).get('/api/lyrics').query(query('Retry song')).expect(200)
  expect(fetch).toHaveBeenCalledTimes(3)
})
it('honors provider Retry-After across lookups without retry storms', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response('', { status: 429, headers: { 'Retry-After': '120' } }))
  vi.stubGlobal('fetch', fetch)
  const response = await request(app).get('/api/lyrics').query(query('Rate limited')).expect(503)
  expect(Number(response.headers['retry-after'])).toBeGreaterThanOrEqual(120)
  await request(app).get('/api/lyrics').query(query('Different request')).expect(503)
  expect(fetch).toHaveBeenCalledTimes(1)
})
