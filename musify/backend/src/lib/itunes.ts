import type { Track } from '../types.js'
import { HttpError } from './http.js'
import { cached } from './infrastructure.js'

interface ItunesResult {
  trackId: number; trackName: string; artistName: string; collectionName?: string;
  artworkUrl100?: string; previewUrl?: string; trackTimeMillis?: number;
  primaryGenreName?: string; releaseDate?: string; trackExplicitness?: string;
}
export async function searchItunes(term: string, limit = 20, country = 'IN', explicit = false): Promise<Track[]> {
  return cached(JSON.stringify([term.toLowerCase(), limit, country, explicit]), async () => {
    const url = new URL('https://itunes.apple.com/search')
    url.search = new URLSearchParams({ term, media: 'music', entity: 'song', limit: String(limit), country, explicit: explicit ? 'Yes' : 'No' }).toString()
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        const res = await fetch(url, { signal: AbortSignal.timeout(6000) })
        if (!res.ok) {
          if (res.status === 429 || res.status >= 500) { if (!attempt) continue }
          throw new HttpError(502, 'Music provider is unavailable. Try again.')
        }
        const data = await res.json() as { results?: ItunesResult[] }
        if (!Array.isArray(data.results)) throw new Error('Invalid provider response')
        return data.results.filter(x => x.previewUrl && x.trackId).map(x => ({
          id: String(x.trackId), title: x.trackName, artist: x.artistName, album: x.collectionName || '',
          art: (x.artworkUrl100 || '').replace('100x100bb', '600x600bb'), preview: x.previewUrl || '',
          duration: Math.round((x.trackTimeMillis || 30000) / 1000), genre: x.primaryGenreName || '',
          source: 'itunes', releaseDate: x.releaseDate, explicit: x.trackExplicitness === 'explicit',
        }))
      } catch (error) { if (attempt || error instanceof HttpError) throw new HttpError(502, 'Music provider is unavailable. Try again.') }
    }
    throw new HttpError(502, 'Music provider is unavailable. Try again.')
  })
}
