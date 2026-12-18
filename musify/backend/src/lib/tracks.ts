import type { Prisma, TrackCache } from '@prisma/client'
import type { Track } from '../types.js'
import { prisma } from '../db.js'

export const storedTrackId = (userId: string, trackId: string | number) => userId + ':' + String(trackId)
export function trackDto(track: TrackCache): Track {
  return { id: track.externalId || track.id, title: track.title, artist: track.artist, album: track.album, art: track.art,
    preview: track.preview, duration: track.duration, genre: track.genre || undefined, source: track.source }
}
// Each account owns its metadata. A client cannot overwrite a different listener's saved tracks.
export async function upsertTrack(track: Track, userId: string, db: Pick<Prisma.TransactionClient, 'trackCache'> = prisma) {
  const id = storedTrackId(userId, track.id)
  const data = { externalId: String(track.id), title: track.title, artist: track.artist, album: track.album || '',
    art: track.art || '', preview: track.preview || '', duration: track.duration, genre: track.genre || '', source: track.source || 'custom' }
  return db.trackCache.upsert({ where: { id }, create: { id, ...data }, update: data })
}
