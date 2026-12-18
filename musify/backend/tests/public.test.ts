import request from 'supertest'
import express from 'express'
import { afterEach, expect, it, vi } from 'vitest'
import { app } from '../src/app.js'
import { limiter } from '../src/lib/infrastructure.js'
afterEach(() => vi.unstubAllGlobals())
it('validates search requests before contacting an upstream', async () => {
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
  await request(app).get('/api/search?q=&limit=10').expect(400)
  await request(app).get('/api/search?q=music&limit=999').expect(400)
  expect(fetch).not.toHaveBeenCalled()
})
it('returns an API error for provider failures instead of empty results', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response('{}', { status: 503 })); vi.stubGlobal('fetch', fetch)
  const response = await request(app).get('/api/search?q=failure-' + Date.now()).expect(502)
  expect(response.body.error).toContain('provider')
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('times out with bounded retry attempts', async () => {
  const fetch = vi.fn().mockRejectedValue(new DOMException('Timed out', 'TimeoutError')); vi.stubGlobal('fetch', fetch)
  await request(app).get('/api/search?q=timeout-' + Date.now()).expect(502)
  expect(fetch).toHaveBeenCalledTimes(2)
})
it('caches search results without needing a database connection', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(JSON.stringify({ results: [{ trackId: 42, trackName: 'Song', artistName: 'Artist', previewUrl: 'https://example.test/audio.mp3' }] }))); vi.stubGlobal('fetch', fetch)
  const q = '/api/search?q=cache-' + Date.now()
  expect((await request(app).get(q).expect(200)).body.tracks).toHaveLength(1)
  await request(app).get(q).expect(200)
  expect(fetch).toHaveBeenCalledTimes(1)
})
it('rate limits requests and provides a retry time', async () => {
  const server = express().use(limiter('test', 2)).get('/', (_req, res) => { res.json({ ok: true }) })
  await request(server).get('/').expect(200)
  await request(server).get('/').expect(200)
  const response = await request(server).get('/').expect(429)
  expect(response.headers['retry-after']).toBeTruthy()
})
it('keeps liveness separate from database readiness', async () => {
  await request(app).get('/health').expect(200)
  await request(app).post('/api/auth/login').set('X-Musify-Request', '1').send('{ bad json').set('Content-Type', 'application/json').expect(400)
})
