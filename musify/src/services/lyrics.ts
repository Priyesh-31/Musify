import type { Track } from '@/types'
import { api } from './libraryApi'

export interface Lyrics {
  id: number; title: string; artist: string; album: string; duration: number
  instrumental: boolean; plainLyrics: string | null; syncedLyrics: string | null; source: 'LRCLIB'
}
export const lyricsKey = (track: Track) => JSON.stringify([track.id, track.title, track.artist, track.album, track.duration])
const cache = new Map<string, { expires: number; lyrics: Lyrics | null }>()
export async function fetchLyrics(track: Track, signal: AbortSignal): Promise<Lyrics | null> {
  const key = lyricsKey(track), hit = cache.get(key)
  if (hit && hit.expires > Date.now()) return hit.lyrics
  const params = new URLSearchParams({ title: track.title, artist: track.artist, album: track.album || '', duration: String(Math.max(0, Math.round(track.duration || 0))) })
  const { lyrics } = await api<{ lyrics: Lyrics | null }>('/lyrics?' + params, { signal })
  if (!signal.aborted) {
    if (cache.size >= 50) cache.delete(cache.keys().next().value!)
    cache.set(key, { lyrics, expires: Date.now() + 300000 })
  }
  return lyrics
}

export interface LyricLine { time: number; text: string }
export function parseLrc(lrc: string | null): LyricLine[] {
  if (!lrc) return []
  const lines: LyricLine[] = []
  for (const raw of lrc.split(/\r?\n/)) {
    const tags = [...raw.matchAll(/\[(\d{1,3}):([0-5]\d)(?:\.(\d{1,3}))?\]/g)]
    if (!tags.length) continue
    const last = tags[tags.length - 1]
    const text = raw.slice(last.index! + last[0].length).replace(/<\d{1,3}:[0-5]\d(?:\.\d{1,3})?>/g, '').trim()
    for (const tag of tags) lines.push({ time: Number(tag[1]) * 60 + Number(tag[2]) + Number('0.' + (tag[3] || '0')), text })
  }
  return lines.some(line => line.text) ? lines.sort((a, b) => a.time - b.time) : []
}
export function activeLyricLine(lines: LyricLine[], seconds: number): number {
  let low = 0, high = lines.length - 1, result = -1
  while (low <= high) {
    const middle = Math.floor((low + high) / 2)
    if (lines[middle].time <= seconds) { result = middle; low = middle + 1 } else high = middle - 1
  }
  return result
}
export function canSyncLyrics(track: Track, audioDuration: number, lyrics: Lyrics): boolean {
  // Preview URLs don't include their start offset within the full recording.
  // Never pretend that preview second zero is the beginning of the song.
  return track.source !== 'itunes' && audioDuration > 0 && track.duration > 0 && lyrics.duration > 0
    && Math.abs(track.duration - lyrics.duration) <= 2 && Math.abs(audioDuration - lyrics.duration) <= 2
    && !/\[offset:\s*[+-]?[1-9]\d*\s*\]/i.test(lyrics.syncedLyrics || '')
}
