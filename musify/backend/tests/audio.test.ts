import request from 'supertest'
import { afterEach, expect, it, vi } from 'vitest'
import { app } from '../src/app.js'

afterEach(() => vi.unstubAllGlobals())
const preview = 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview123/test/preview.m4a'
function silentWav() {
  const data = Buffer.alloc(44 + 3200)
  data.write('RIFF'); data.writeUInt32LE(data.length - 8, 4); data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22)
  data.writeUInt32LE(16000, 24); data.writeUInt32LE(32000, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34)
  data.write('data', 36); data.writeUInt32LE(3200, 40)
  return data
}
it('rejects arbitrary URLs before any network access', async () => {
  const fetch = vi.fn(); vi.stubGlobal('fetch', fetch)
  for (const url of ['http://127.0.0.1/private', 'https://evil.test/test.m4a', 'https://audio-ssl.itunes.apple.com:444/itunes-assets/AudioPreview1/test.m4a', 'https://audio-ssl.itunes.apple.com/not-preview.m4a']) {
    await request(app).get('/api/audio/preview').query({ url }).expect(400)
  }
  expect(fetch).not.toHaveBeenCalled()
})
it('converts preview bytes to MP3 and serves seek ranges without another download', async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(silentWav())); vi.stubGlobal('fetch', fetch)
  const response = await request(app).get('/api/audio/preview').query({ url: preview }).expect(200)
  expect(response.headers['content-type']).toBe('audio/mpeg')
  expect(Number(response.headers['content-length'])).toBeGreaterThan(100)
  expect(response.headers['cross-origin-resource-policy']).toBe('cross-origin')
  expect(fetch).toHaveBeenCalledWith(preview, expect.objectContaining({ redirect: 'error', signal: expect.any(AbortSignal) }))
  const part = await request(app).get('/api/audio/preview').query({ url: preview }).set('Range', 'bytes=0-99').expect(206)
  expect(part.headers['content-range']).toMatch(/^bytes 0-99\//)
  expect(Number(part.headers['content-length'])).toBe(100)
  await request(app).get('/api/audio/preview').query({ url: preview }).set('Range', 'bytes=9999999-').expect(416)
  expect(fetch).toHaveBeenCalledTimes(1)
})
it('returns a clean error when the upstream audio is unavailable', async () => {
  vi.stubGlobal('fetch', vi.fn().mockResolvedValue(new Response('', { status: 403 })))
  await request(app).get('/api/audio/preview').query({ url: preview.replace('test/', 'failure/') }).expect(502)
})
