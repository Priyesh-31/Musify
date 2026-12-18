import { randomUUID } from 'node:crypto'
import request from 'supertest'
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest'
import { app } from '../src/app.js'
import { prisma } from '../src/db.js'

const enabled = !!process.env.TEST_DATABASE_URL
if (enabled && !new URL(process.env.TEST_DATABASE_URL!).pathname.endsWith('_test')) throw new Error('Integration tests require a dedicated database ending in _test')
describe.skipIf(!enabled)('PostgreSQL API integration', () => {
  const a = request.agent(app), b = request.agent(app)
  const suffix = randomUUID()
  const email = suffix + '@musify.test', otherEmail = 'other-' + email
  const password = 'test-password-very-long'
  const track = { id: 'test-' + suffix, title: 'Test track', artist: 'Test artist', album: '', art: '', preview: 'https://example.test/audio.mp3', duration: 30, source: 'custom' }
  const second = { ...track, id: track.id + '-2' }, third = { ...track, id: track.id + '-3' }
  const playlistId = randomUUID()
  let userId: string
  beforeAll(async () => {
    const response = await a.post('/api/auth/register').set('X-Musify-Request', '1').send({ email, password, name: 'Test Listener' }).expect(201)
    userId = response.body.user.id
    expect(response.headers['set-cookie'][0]).toContain('HttpOnly')
    expect(response.headers['set-cookie'][0]).toContain('SameSite=Lax')
    await b.post('/api/auth/register').set('X-Musify-Request', '1').send({ email: otherEmail, password, name: 'Other Listener' }).expect(201)
  })
  afterAll(async () => {
    await prisma.user.deleteMany({ where: { email: { in: [email, otherEmail] } } })
    await prisma.trackCache.deleteMany({ where: { externalId: { in: [track.id, second.id, third.id] } } })
    await prisma.$disconnect()
  })
  it('rejects device-only access and invalid sessions', async () => {
    await request(app).get('/api/library?deviceId=known-device-id').expect(401)
    await request(app).get('/api/library').set('Cookie', 'musify_session=' + '0'.repeat(64)).expect(401)
  })
  it('hashes passwords and rejects wrong credentials', async () => {
    const user = await prisma.user.findUniqueOrThrow({ where: { email } })
    expect(user.passwordHash).not.toContain(password)
    expect(user.passwordHash?.length).toBeGreaterThan(100)
    await request(app).post('/api/auth/login').set('X-Musify-Request', '1').send({ email, password: 'wrong-password-long' }).expect(401)
  })
  it('rejects CSRF and invalid input without persisting', async () => {
    await a.post('/api/library/likes').send({ track }).expect(403)
    await a.post('/api/library/likes').set('X-Musify-Request', '1').set('Origin', 'https://evil.test').send({ track }).expect(403)
    await a.post('/api/library/likes').set('X-Musify-Request', '1').send({ track: { ...track, duration: -1 } }).expect(400)
    await a.get('/api/library?limit=100000').expect(400)
  })
  it('prevents cookie changes from syncing another account’s pending queue', async () => {
    await b.post('/api/library/likes').set('X-Musify-Request', '1').set('X-Musify-Account', userId).send({ track }).expect(401)
  })
  it('makes duplicate likes idempotent and isolates libraries', async () => {
    await Promise.all([0, 1].map(() => a.post('/api/library/likes').set('X-Musify-Request', '1').send({ track }).expect(201)))
    expect((await a.get('/api/library').expect(200)).body.likes).toHaveLength(1)
    expect((await b.get('/api/library').expect(200)).body.likes).toHaveLength(0)
    await a.delete('/api/library/likes/' + track.id).set('X-Musify-Request', '1').expect(200)
    expect((await a.get('/api/library').expect(200)).body.likes).toHaveLength(0)
  })
  it('keeps repeat-play history while deduplicating retries', async () => {
    const event = { track, eventId: randomUUID(), playedAt: new Date().toISOString() }
    await a.post('/api/library/recents').set('X-Musify-Request', '1').send(event).expect(201)
    await a.post('/api/library/recents').set('X-Musify-Request', '1').send(event).expect(201)
    await a.post('/api/library/recents').set('X-Musify-Request', '1').send({ ...event, eventId: randomUUID() }).expect(201)
    expect((await a.get('/api/library').expect(200)).body.recents).toHaveLength(2)
  })
  it('isolates saved metadata between accounts and returns public track IDs', async () => {
    await a.post('/api/library/likes').set('X-Musify-Request', '1').send({ track }).expect(201)
    await b.post('/api/library/likes').set('X-Musify-Request', '1').send({ track: { ...track, title: 'Other account metadata' } }).expect(201)
    expect((await a.get('/api/library')).body.likes[0]).toMatchObject({ id: track.id, title: track.title })
    expect((await b.get('/api/library')).body.likes[0].title).toBe('Other account metadata')
    expect((await a.get('/api/library/liked-ids')).body.ids).toEqual([track.id])
  })
  it('creates playlists idempotently and enforces ownership', async () => {
    const body = { id: playlistId, name: 'My playlist' }
    await a.post('/api/playlists').set('X-Musify-Request', '1').send(body).expect(201)
    await a.post('/api/playlists').set('X-Musify-Request', '1').send(body).expect(201)
    await b.post('/api/playlists').set('X-Musify-Request', '1').send({ ...body, name: 'Hijacked' }).expect(409)
    await b.get('/api/playlists/' + playlistId).expect(404)
    await b.patch('/api/playlists/' + playlistId).set('X-Musify-Request', '1').send({ name: 'Hijacked' }).expect(404)
    await b.post('/api/playlists/' + playlistId + '/tracks').set('X-Musify-Request', '1').send({ track }).expect(404)
    await b.put('/api/playlists/' + playlistId + '/order').set('X-Musify-Request', '1').send({ trackIds: [] }).expect(404)
    await b.delete('/api/playlists/' + playlistId).set('X-Musify-Request', '1').expect(200)
    expect((await a.get('/api/playlists/' + playlistId)).body.playlist.name).toBe('My playlist')
  })
  it('handles concurrent duplicate tracks, deletion gaps and atomic reorder', async () => {
    const url = '/api/playlists/' + playlistId
    await Promise.all([track, track, second].map(track => a.post(url + '/tracks').set('X-Musify-Request', '1').send({ track }).expect(201)))
    expect((await a.get(url)).body.playlist.tracks).toHaveLength(2)
    await a.delete(url + '/tracks/' + track.id).set('X-Musify-Request', '1').expect(200)
    await a.post(url + '/tracks').set('X-Musify-Request', '1').send({ track: third }).expect(201)
    await a.put(url + '/order').set('X-Musify-Request', '1').send({ trackIds: [third.id, second.id] }).expect(200)
    expect((await a.get(url)).body.playlist.tracks.map((t: { id: string }) => t.id)).toEqual([third.id, second.id])
    await a.put(url + '/order').set('X-Musify-Request', '1').send({ trackIds: [third.id, third.id] }).expect(409)
    expect((await a.get(url + '?limit=1')).body.nextOffset).toBe(1)
  })
  it('returns clean errors on database failure and keeps serving requests', async () => {
    vi.spyOn(prisma.userLike, 'findMany').mockRejectedValueOnce(new Error('secret database details'))
    const response = await a.get('/api/library').expect(500)
    expect(response.body.error).not.toContain('secret')
    expect(response.headers['x-request-id']).toBeTruthy()
    await request(app).get('/health').expect(200)
  })
  it('exports owned data and requires reauthentication for deletion', async () => {
    const exported = await a.get('/api/auth/export').expect(200)
    expect(exported.body.user.email).toBe(email)
    expect(exported.body.user.passwordHash).toBeUndefined()
    expect(exported.body.playlists).toHaveLength(1)
    await b.delete('/api/auth/account').set('X-Musify-Request', '1').send({ password: 'wrong' }).expect(401)
    await b.delete('/api/auth/account').set('X-Musify-Request', '1').send({ password }).expect(200)
    await b.get('/api/auth/me').expect(401)
  })
  it('invalidates sessions on logout', async () => {
    await a.post('/api/auth/logout').set('X-Musify-Request', '1').expect(200)
    await a.get('/api/auth/me').expect(401)
    expect(await prisma.session.count({ where: { userId } })).toBe(0)
  })
})
