import type { Track, User, SavedPlaylist } from '@/types'

function resolveApiBase() {
  const configured = (import.meta.env.VITE_API_BASE_URL || '').replace(/\/$/, '')
  if (!configured || !import.meta.env.DEV) return configured
  const url = new URL(configured, location.origin)
  const loopback = ['localhost', '127.0.0.1']
  if (loopback.includes(url.hostname) && loopback.includes(location.hostname)) url.hostname = location.hostname
  return url.toString().replace(/\/$/, '')
}
export const API_BASE = resolveApiBase()
export class ApiError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export async function api<T>(path: string, init: RequestInit = {}): Promise<T> {
  let account: { id: string } | null = null
  try { account = JSON.parse(localStorage.getItem('musify-account') || 'null') } catch { /* No cached account. */ }
  const res = await fetch(API_BASE + '/api' + path, {
    ...init, credentials: 'include', signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(15000)]) : AbortSignal.timeout(15000),
    headers: { 'Content-Type': 'application/json', 'X-Musify-Request': '1', ...(account && !path.startsWith('/auth/') ? { 'X-Musify-Account': account.id } : {}), ...init.headers },
  })
  const data = await res.json().catch(() => {
    if (res.ok) throw new Error('Invalid response from the server. Please retry.')
    return {}
  }) as { error?: string } & T
  if (!res.ok) throw new ApiError(res.status, data.error || 'Request failed (' + res.status + ')')
  return data
}
export const getSession = () => api<{ user: User }>('/auth/me')
export async function fetchLikedIds() {
  const ids: string[] = []
  let cursor: string | null = null
  do {
    const page: { ids: string[]; nextCursor: string | null } = await api('/library/liked-ids' + (cursor ? '?cursor=' + encodeURIComponent(cursor) : ''))
    ids.push(...page.ids); cursor = page.nextCursor
  } while (cursor)
  return ids
}
export const fetchLibraryState = (offset = 0) => api<{ likes: Track[]; recents: Track[]; nextOffset: number | null }>('/library?limit=100&offset=' + offset)
export const fetchPlaylists = (offset = 0) => api<{ playlists: SavedPlaylist[]; nextOffset: number | null }>('/playlists?limit=50&offset=' + offset)
export const fetchPlaylist = (id: string, offset = 0) => api<{ playlist: SavedPlaylist; nextOffset: number | null }>('/playlists/' + encodeURIComponent(id) + '?limit=100&offset=' + offset)
export const persistLike = (track: Track) => api('/library/likes', { method: 'POST', body: JSON.stringify({ track }) })
export const removeLike = (id: string | number) => api('/library/likes/' + encodeURIComponent(id), { method: 'DELETE' })
export const addRecent = (track: Track) => api('/library/recents', { method: 'POST', body: JSON.stringify({ track, eventId: track.eventId, playedAt: track.playedAt }) })
