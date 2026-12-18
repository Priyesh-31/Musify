import { create } from 'zustand'
import type { Track, ViewId, CollectionMeta, User, SavedPlaylist, PendingChange } from '@/types'
import { api, ApiError, getSession, fetchLibraryState, fetchLikedIds, fetchPlaylists, fetchPlaylist } from '@/services/libraryApi'
import { readLocal, writeLocal } from '@/services/storage'
export { usePlayerStore, audioEl } from './player'

interface LibrarySnapshot {
  likedTracks: Record<string, Track>; likedIds: string[]; recentTracks: Track[]; playlists: SavedPlaylist[]; pending: PendingChange[]
}
const empty = (): LibrarySnapshot => ({ likedTracks: {}, likedIds: [], recentTracks: [], playlists: [], pending: [] })
const cacheKey = (owner: string) => 'musify-library-v2:' + owner
const initialUser = readLocal<User | null>('musify-account', null)
const initialOwner = initialUser?.id || 'guest'
function readSnapshot(owner: string): LibrarySnapshot {
  const cached = readLocal<LibrarySnapshot>(cacheKey(owner), empty())
  return { ...empty(), ...cached, likedIds: cached.likedIds || Object.keys(cached.likedTracks || {}) }
}
const initial = readSnapshot(initialOwner)
let syncPromise: Promise<void> | null = null
let retryTimer: ReturnType<typeof setTimeout> | undefined
let retryCount = 0
let generation = 0
let mutationVersion = 0

interface AppStore extends LibrarySnapshot {
  user: User | null; owner: string; authReady: boolean
  syncStatus: 'local' | 'syncing' | 'synced' | 'offline' | 'attention'
  syncError: string | null; libraryOffset: number | null; playlistOffset: number | null
  view: ViewId; activePlaylistId: string | null; playlistLoading: boolean
  searchQuery: string; homeGenre: string; chartIndex: number
  collectionTracks: Track[]; collectionMeta: CollectionMeta | null; collectionLoading: boolean
  toast: string | null; toastTimer: ReturnType<typeof setTimeout> | null
  modal: 'auth' | 'playlist' | 'addTrack' | null; selectedTrack: Track | null
  queueOpen: boolean; sidebarOpen: boolean
  setView: (view: ViewId) => void
  setCollection: (tracks: Track[], meta: CollectionMeta) => void
  setCollectionLoading: (loading: boolean) => void
  showToast: (message: string) => void
  toggleLike: (track: Track) => void
  isLiked: (id: string | number) => boolean
  addToRecent: (track: Track) => void
  hydrateLibrary: () => Promise<void>
  sync: () => Promise<void>
  refresh: () => Promise<void>
  loadMoreLibrary: () => Promise<void>
  loadMorePlaylists: () => Promise<void>
  setAccount: (user: User | null) => Promise<void>
  createPlaylist: (name: string, tracks?: Track[], description?: string, cover?: string) => string | null
  editPlaylist: (id: string, data: Partial<Pick<SavedPlaylist, 'name' | 'description' | 'cover'>>) => void
  deletePlaylist: (id: string) => void
  addPlaylistTrack: (id: string, track: Track) => void
  removePlaylistTrack: (id: string, trackId: string | number) => void
  reorderPlaylist: (id: string, tracks: Track[]) => void
  openPlaylist: (id: string, more?: boolean) => Promise<void>
  discardPending: () => Promise<void>
  importGuest: () => void
}
function snapshot(s: AppStore): LibrarySnapshot {
  return { likedTracks: s.likedTracks, likedIds: s.likedIds, recentTracks: s.recentTracks, playlists: s.playlists, pending: s.pending }
}
// State and its pending writes are persisted together before reporting success.
function commit(patch: Partial<LibrarySnapshot>, changes: Omit<PendingChange, 'id'>[] = []): boolean {
  const s = useAppStore.getState()
  const next = { ...snapshot(s), ...patch, pending: [...(patch.pending ?? s.pending), ...(s.user ? changes.map(c => ({ ...c, id: crypto.randomUUID() })) : [])] }
  try { writeLocal(cacheKey(s.owner), next) }
  catch { s.showToast('Storage is full or blocked. This change was not saved.'); return false }
  mutationVersion++
  useAppStore.setState({ ...next, syncStatus: s.user ? 'syncing' : 'local' })
  if (s.user) void s.sync()
  return true
}
export const useAppStore = create<AppStore>((set, get) => ({
  ...initial, user: initialUser, owner: initialOwner, authReady: false,
  syncStatus: 'local', syncError: null, libraryOffset: null, playlistOffset: null,
  view: 'home', activePlaylistId: null, playlistLoading: false,
  searchQuery: '', homeGenre: 'Pop', chartIndex: 0,
  collectionTracks: [], collectionMeta: null, collectionLoading: false,
  toast: null, toastTimer: null, modal: null, selectedTrack: null, queueOpen: false, sidebarOpen: false,
  setView: view => set({ view, activePlaylistId: view === 'playlist' ? get().activePlaylistId : null, sidebarOpen: false }),
  setCollection: (tracks, meta) => set({ collectionTracks: tracks, collectionMeta: meta, view: 'collection', activePlaylistId: null, sidebarOpen: false }),
  setCollectionLoading: collectionLoading => set({ collectionLoading }),
  showToast: toast => {
    if (get().toastTimer) clearTimeout(get().toastTimer!)
    set({ toast, toastTimer: setTimeout(() => set({ toast: null }), 4500) })
  },
  isLiked: id => get().likedIds.includes(String(id)),
  toggleLike: track => {
    const likedTracks = { ...get().likedTracks }
    const liked = get().isLiked(track.id)
    if (liked) delete likedTracks[String(track.id)]
    else likedTracks[String(track.id)] = track
    const likedIds = liked ? get().likedIds.filter(id => id !== String(track.id)) : [...get().likedIds, String(track.id)]
    if (commit({ likedTracks, likedIds }, [{ method: liked ? 'DELETE' : 'POST', path: liked ? '/library/likes/' + encodeURIComponent(track.id) : '/library/likes', ...(!liked ? { body: { track } } : {}) }])) get().showToast(liked ? 'Removed locally' : 'Saved locally')
  },
  addToRecent: track => {
    const recent = { ...track, eventId: crypto.randomUUID(), playedAt: new Date().toISOString() }
    commit({ recentTracks: [recent, ...get().recentTracks].slice(0, 200) }, [{ method: 'POST', path: '/library/recents', body: { track, eventId: recent.eventId, playedAt: recent.playedAt } }])
  },
  hydrateLibrary: async () => {
    try {
      const { user } = await getSession()
      if (get().owner !== user.id) await get().setAccount(user)
      else { set({ user, authReady: true }); await get().sync() }
    } catch (err) {
      if (err instanceof ApiError && err.status === 401) {
        if (get().user) set({ authReady: true, syncStatus: 'attention', syncError: 'Session expired. Sign in to sync this account.' })
        else set({ authReady: true, syncStatus: 'local' })
      } else set({ authReady: true, syncStatus: get().user ? 'offline' : 'local', syncError: 'Server unavailable. Your library is saved on this device.' })
    }
  },
  setAccount: async user => {
    generation++; clearTimeout(retryTimer); retryCount = 0
    const owner = user?.id || 'guest'
    writeLocal('musify-account', user)
    const next = readSnapshot(owner)
    set({ ...next, owner, user, authReady: true, ...(get().view === 'playlist' && get().authReady ? { view: 'home' as const, activePlaylistId: null } : {}), modal: null, syncError: null, syncStatus: user ? 'syncing' : 'local', libraryOffset: null, playlistOffset: null })
    // Wait for an old account's request to settle before starting a new queue.
    if (syncPromise) await syncPromise
    if (user) await get().sync()
  },
  sync: async () => {
    if (!get().user) return
    if (syncPromise) return syncPromise
    clearTimeout(retryTimer)
    const owner = get().owner, epoch = generation
    const run = async () => {
      set({ syncStatus: 'syncing', syncError: null })
      try {
        const { user } = await getSession()
        if (epoch !== generation) return
        if (user.id !== owner) throw new ApiError(401, 'Sign back into this account before syncing its changes.')
        while (get().pending.length && epoch === generation) {
          const change = get().pending[0]
          await api(change.path, { method: change.method, headers: { 'X-Musify-Account': owner }, ...(change.body ? { body: JSON.stringify(change.body) } : {}) })
          if (epoch !== generation) return
          const next = { ...snapshot(get()), pending: get().pending.filter(c => c.id !== change.id) }
          writeLocal(cacheKey(owner), next)
          set(next)
        }
        if (epoch !== generation) return
        await get().refresh()
        retryCount = 0
        if (epoch === generation) set({ syncStatus: get().pending.length ? 'syncing' : 'synced' })
      } catch (err) {
        if (epoch !== generation) return
        const terminal = err instanceof ApiError && [400, 401, 403, 404, 409, 413].includes(err.status)
        set({ syncStatus: terminal ? 'attention' : 'offline', syncError: err instanceof Error ? err.message : 'Unable to sync' })
        if (!terminal && retryCount < 6) {
          const delay = Math.min(60000, 2000 * 2 ** retryCount++) + Math.random() * 500
          retryTimer = setTimeout(() => { void get().sync() }, delay)
        }
      }
    }
    syncPromise = run().finally(() => {
      syncPromise = null
      if (get().owner === owner && get().pending.length && get().syncStatus === 'syncing') void get().sync()
    })
    return syncPromise
  },
  refresh: async () => {
    if (!get().user) return
    const owner = get().owner, version = mutationVersion
    const [library, listing, likedIds] = await Promise.all([fetchLibraryState(), fetchPlaylists(), fetchLikedIds()])
    if (owner !== get().owner || version !== mutationVersion || get().pending.length) return
    const next = { likedTracks: Object.fromEntries(library.likes.map(t => [String(t.id), t])), likedIds, recentTracks: library.recents,
      playlists: listing.playlists.map(p => ({ ...p, tracks: get().playlists.find(c => c.id === p.id)?.tracks || [], nextOffset: 0 })), pending: [] }
    writeLocal(cacheKey(owner), next)
    set({ ...next, libraryOffset: library.nextOffset, playlistOffset: listing.nextOffset })
    if (get().view === 'playlist' && get().activePlaylistId) await get().openPlaylist(get().activePlaylistId!)
  },
  loadMoreLibrary: async () => {
    const offset = get().libraryOffset, owner = get().owner, version = mutationVersion
    if (offset === null || !get().user) return
    try {
      const data = await fetchLibraryState(offset)
      if (owner !== get().owner || version !== mutationVersion) return
      const patch = { likedTracks: { ...get().likedTracks, ...Object.fromEntries(data.likes.map(t => [String(t.id), t])) }, recentTracks: [...new Map([...get().recentTracks, ...data.recents].map(t => [t.eventId, t])).values()] }
      writeLocal(cacheKey(owner), { ...snapshot(get()), ...patch })
      set({ ...patch, libraryOffset: data.nextOffset })
    } catch (error) { get().showToast(error instanceof Error ? error.message : 'Could not load library') }
  },
  loadMorePlaylists: async () => {
    const offset = get().playlistOffset, owner = get().owner, version = mutationVersion
    if (offset === null || !get().user) return
    try {
      const data = await fetchPlaylists(offset)
      if (owner !== get().owner || version !== mutationVersion) return
      const playlists = [...new Map([...get().playlists, ...data.playlists.map(p => ({ ...p, tracks: get().playlists.find(c => c.id === p.id)?.tracks || [], nextOffset: 0 }))].map(p => [p.id, p])).values()]
      writeLocal(cacheKey(owner), { ...snapshot(get()), playlists })
      set({ playlists, playlistOffset: data.nextOffset })
    } catch (error) { get().showToast(error instanceof Error ? error.message : 'Could not load playlists') }
  },
  createPlaylist: (name, tracks = [], description = '', cover = '') => {
    name = name.trim()
    if (!name || name.length > 80) { get().showToast('Enter a playlist name with 1–80 characters'); return null }
    const id = crypto.randomUUID()
    const unique = [...new Map(tracks.map(t => [String(t.id), t])).values()]
    const playlist: SavedPlaylist = { id, name, description, cover, tracks: unique, trackCount: unique.length, nextOffset: null }
    const changes = [{ method: 'POST', path: '/playlists', body: { id, name, description, cover } }, ...unique.map(track => ({ method: 'POST', path: '/playlists/' + id + '/tracks', body: { track } }))]
    if (!commit({ playlists: [playlist, ...get().playlists] }, changes)) return null
    set({ activePlaylistId: id, view: 'playlist', modal: null, sidebarOpen: false })
    get().showToast('Playlist saved locally')
    return id
  },
  editPlaylist: (id, data) => {
    if (data.name !== undefined) {
      data = { ...data, name: data.name.trim() }
      if (!data.name || data.name.length > 80) { get().showToast('Enter a playlist name with 1–80 characters'); return }
    }
    commit({ playlists: get().playlists.map(p => p.id === id ? { ...p, ...data } : p) }, [{ method: 'PATCH', path: '/playlists/' + id, body: data }])
  },
  deletePlaylist: id => {
    if (commit({ playlists: get().playlists.filter(p => p.id !== id) }, [{ method: 'DELETE', path: '/playlists/' + id }])) set({ view: 'home', activePlaylistId: null })
  },
  addPlaylistTrack: (id, track) => {
    const playlist = get().playlists.find(p => p.id === id)
    if (!playlist || playlist.tracks.some(t => String(t.id) === String(track.id))) return
    if (commit({ playlists: get().playlists.map(p => p.id === id ? { ...p, tracks: [...p.tracks, track], trackCount: p.trackCount + 1 } : p) }, [{ method: 'POST', path: '/playlists/' + id + '/tracks', body: { track } }])) get().showToast('Added to playlist locally')
  },
  removePlaylistTrack: (id, trackId) => {
    commit({ playlists: get().playlists.map(p => p.id === id ? { ...p, tracks: p.tracks.filter(t => String(t.id) !== String(trackId)), trackCount: Math.max(0, p.trackCount - 1) } : p) }, [{ method: 'DELETE', path: '/playlists/' + id + '/tracks/' + encodeURIComponent(trackId) }])
  },
  reorderPlaylist: (id, tracks) => {
    commit({ playlists: get().playlists.map(p => p.id === id ? { ...p, tracks } : p) }, [{ method: 'PUT', path: '/playlists/' + id + '/order', body: { trackIds: tracks.map(t => String(t.id)) } }])
  },
  openPlaylist: async (id, more = false) => {
    set({ activePlaylistId: id, view: 'playlist', sidebarOpen: false })
    const p = get().playlists.find(p => p.id === id)
    if (!get().user || get().pending.length) return
    const owner = get().owner, version = mutationVersion
    set({ playlistLoading: true })
    try {
      const data = await fetchPlaylist(id, more ? p?.nextOffset || 0 : 0)
      if (owner !== get().owner || version !== mutationVersion) return
      const playlist = { ...data.playlist, tracks: more ? [...(p?.tracks || []), ...data.playlist.tracks] : data.playlist.tracks, nextOffset: data.nextOffset }
      const playlists = get().playlists.some(p => p.id === id) ? get().playlists.map(p => p.id === id ? playlist : p) : [...get().playlists, playlist]
      writeLocal(cacheKey(owner), { ...snapshot(get()), playlists })
      set({ playlists })
    } catch (err) { get().showToast(err instanceof Error ? err.message : 'Unable to load playlist') }
    finally { if (owner === get().owner) set({ playlistLoading: false }) }
  },
  discardPending: async () => {
    if (syncPromise) await syncPromise
    if (commit({ pending: [] })) await get().sync()
  },
  importGuest: () => {
    if (!get().user) return
    const guest = readSnapshot('guest')
    const likes = Object.values(guest.likedTracks).filter(t => !get().isLiked(t.id))
    if (!commit({ likedTracks: { ...get().likedTracks, ...guest.likedTracks }, likedIds: [...new Set([...get().likedIds, ...guest.likedIds])] }, likes.map(track => ({ method: 'POST', path: '/library/likes', body: { track } })))) return
    guest.playlists.forEach(p => get().createPlaylist(p.name, p.tracks, p.description, p.cover))
    get().showToast('Local library copied to your account')
  },
}))
