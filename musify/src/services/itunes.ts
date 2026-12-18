import type { Track, ItunesResponse, ItunesResult } from '@/types'
import { api } from './libraryApi'
import { readLocal } from './storage'

function mapResult(r: ItunesResult): Track {
  return { id: String(r.trackId), title: r.trackName || 'Unknown title', artist: r.artistName || 'Unknown artist', album: r.collectionName || '',
    art: (r.artworkUrl100 || '').replace('100x100bb', '400x400bb'), preview: r.previewUrl || '',
    duration: Math.round((r.trackTimeMillis || 30000) / 1000), genre: r.primaryGenreName || '', source: 'itunes',
    releaseDate: r.releaseDate, explicit: r.trackExplicitness === 'explicit' }
}
export async function searchItunes(term: string, limit = 20, signal?: AbortSignal): Promise<Track[]> {
  const settings = readLocal('musify-settings', { country: 'IN', explicit: false })
  const params = new URLSearchParams({ q: term, limit: String(Math.min(limit, 50)), country: settings.country, explicit: String(settings.explicit) })
  try { return (await api<{ tracks: Track[] }>('/search?' + params, { signal })).tracks }
  catch (error) { if (signal?.aborted) throw error }
  const controller = new AbortController()
  const abort = () => controller.abort()
  signal?.addEventListener('abort', abort, { once: true })
  if (signal?.aborted) controller.abort()
  const timeout = setTimeout(abort, 8000)
  try {
    const query = new URLSearchParams({ term, limit: String(Math.min(limit, 50)), media: 'music', entity: 'song', country: settings.country, explicit: settings.explicit ? 'Yes' : 'No' })
    const response = await fetch('https://itunes.apple.com/search?' + query, { signal: controller.signal })
    if (!response.ok) throw new Error('Music provider unavailable')
    const data = await response.json() as ItunesResponse
    if (!Array.isArray(data.results)) throw new Error('Invalid music response')
    return data.results.filter(r => r.previewUrl && r.trackId).map(mapResult)
  } catch (error) {
    if (signal?.aborted) throw error
    throw new Error('Music could not be loaded. Check your connection and try again.')
  } finally { clearTimeout(timeout); signal?.removeEventListener('abort', abort) }
}
export const searchGenre = (genre: string, limit = 20) => searchItunes(genre + ' hits', limit)
export const GENRE_QUERIES: Record<string, string> = {
  top: 'top hits ' + new Date().getFullYear(), pop: 'pop hits', electronic: 'electronic dance',
  hiphop: 'hip hop hits', rock: 'rock hits', rnb: 'rnb soul', jazz: 'jazz', classical: 'classical piano',
  indie: 'indie alternative', new: 'new music ' + new Date().getFullYear(),
}
