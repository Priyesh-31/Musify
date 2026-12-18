import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useAppStore as store } from './index'
import { api, getSession, fetchLibraryState, fetchPlaylists, fetchLikedIds } from '@/services/libraryApi'
import type { Track } from '@/types'
vi.mock('@/services/libraryApi', async importOriginal => {
  const actual = await importOriginal<typeof import('@/services/libraryApi')>()
  return { ...actual, api: vi.fn(), getSession: vi.fn(), fetchLibraryState: vi.fn(), fetchPlaylists: vi.fn(), fetchLikedIds: vi.fn() }
})
const user = { id: 'account-a', name: 'A', email: 'a@example.test' }
const track: Track = { id: 'x', title: 'Track', artist: 'Artist', album: '', art: '', preview: 'https://example.test/a', duration: 30 }
beforeEach(() => {
  vi.useFakeTimers(); localStorage.clear()
  store.setState({ likedTracks: {}, likedIds: [], recentTracks: [], playlists: [], pending: [], user: null, owner: 'guest', syncStatus: 'local', activePlaylistId: null, view: 'home', authReady: false })
  vi.mocked(api).mockReset(); vi.mocked(getSession).mockReset()
  vi.mocked(getSession).mockResolvedValue({ user })
  vi.mocked(fetchLibraryState).mockResolvedValue({ likes: [], recents: [], nextOffset: null })
  vi.mocked(fetchPlaylists).mockResolvedValue({ playlists: [], nextOffset: null })
  vi.mocked(fetchLikedIds).mockResolvedValue([])
})
afterEach(() => { vi.clearAllTimers(); vi.useRealTimers() })
it('library refresh does not reopen a playlist after navigating to Search', async () => {
  store.setState({ user, owner: user.id, view: 'playlist', activePlaylistId: 'old-playlist' })
  store.getState().setView('search')
  await store.getState().refresh()
  expect(store.getState().view).toBe('search')
  expect(store.getState().activePlaylistId).toBeNull()
})
it('account hydration preserves the requested public page', async () => {
  store.setState({ view: 'search', searchQuery: 'night drive' })
  await store.getState().hydrateLibrary()
  expect(store.getState().view).toBe('search')
  expect(store.getState().searchQuery).toBe('night drive')
})
it('saves guest likes durably without claiming a server sync', () => {
  store.getState().toggleLike(track)
  const cached = JSON.parse(localStorage.getItem('musify-library-v2:guest')!)
  expect(cached.likedTracks.x).toEqual(track)
  expect(cached.pending).toEqual([])
  expect(api).not.toHaveBeenCalled()
  expect(store.getState().syncStatus).toBe('local')
})
it('keeps failed changes, then replays like/unlike in order on reconnect', async () => {
  store.setState({ user, owner: user.id })
  vi.mocked(api).mockRejectedValue(new TypeError('Network error'))
  store.getState().toggleLike(track)
  await store.getState().sync()
  expect(store.getState().pending).toHaveLength(1)
  expect(store.getState().syncStatus).toBe('offline')
  store.getState().toggleLike(track)
  await store.getState().sync()
  expect(store.getState().pending).toHaveLength(2)
  vi.mocked(api).mockReset().mockResolvedValue({ ok: true })
  await store.getState().sync()
  expect(vi.mocked(api).mock.calls.map(c => c[1]?.method)).toEqual(['POST', 'DELETE'])
  expect(vi.mocked(api).mock.calls[0][1]?.headers).toEqual({ 'X-Musify-Account': user.id })
  expect(store.getState().pending).toHaveLength(0)
  expect(store.getState().likedTracks).toEqual({})
})
it('never sends pending changes under another account session', async () => {
  store.setState({ user, owner: user.id })
  vi.mocked(getSession).mockResolvedValue({ user: { ...user, id: 'account-b' } })
  store.getState().toggleLike(track)
  await store.getState().sync()
  expect(api).not.toHaveBeenCalled()
  expect(store.getState().pending).toHaveLength(1)
  expect(store.getState().syncStatus).toBe('attention')
})
it('does not report success when local storage cannot save the change', () => {
  vi.spyOn(Storage.prototype, 'setItem').mockImplementationOnce(() => { throw new Error('Quota exceeded') })
  store.getState().toggleLike(track)
  expect(store.getState().likedTracks).toEqual({})
  expect(store.getState().toast).toContain('not saved')
})
it('records repeat plays with different idempotency keys', async () => {
  store.setState({ user, owner: user.id })
  vi.mocked(api).mockRejectedValue(new TypeError('Offline'))
  store.getState().addToRecent(track)
  await store.getState().sync()
  store.getState().addToRecent(track)
  await store.getState().sync()
  expect(store.getState().recentTracks).toHaveLength(2)
  const [a, b] = store.getState().recentTracks
  expect(a.eventId).not.toBe(b.eventId)
  expect(store.getState().pending).toHaveLength(2)
})
it('unlikes older favourites even when their metadata page has not loaded', async () => {
  store.setState({ user, owner: user.id, likedIds: [String(track.id)], likedTracks: {} })
  vi.mocked(api).mockRejectedValue(new TypeError('Offline'))
  expect(store.getState().isLiked(track.id)).toBe(true)
  store.getState().toggleLike(track)
  await store.getState().sync()
  expect(store.getState().pending[0]).toMatchObject({ method: 'DELETE', path: '/library/likes/x' })
  expect(store.getState().isLiked(track.id)).toBe(false)
})
