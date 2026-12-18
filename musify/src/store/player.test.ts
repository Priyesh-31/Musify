import { beforeEach, expect, it, vi } from 'vitest'
import { usePlayerStore as store, audioEl } from './player'
import type { Track } from '@/types'
const tracks: Track[] = ['a', 'b', 'c'].map(id => ({ id, title: id, artist: 'Test', album: '', art: '', preview: 'https://example.test/' + id, duration: 30 }))
beforeEach(() => {
  localStorage.clear()
  store.setState({ currentTrack: null, queue: [], queueIndex: -1, isPlaying: false, isShuffle: false, repeatMode: 'off', shuffleBag: [], history: [], error: null, volume: .75 })
  audioEl.pause(); audioEl.currentTime = 0
})
it('playing a standalone item puts it into the queue at the correct index', () => {
  store.getState().playItem(tracks[1])
  expect(store.getState().queueIndex).toBe(0)
  expect(store.getState().queue).toEqual([tracks[1]])
})
it('plays and restores AAC tracks through the MP3 API on unsupported browsers', () => {
  vi.mocked(audioEl.canPlayType).mockReturnValue('')
  const track = { ...tracks[0], preview: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview1/test.m4a' }
  store.getState().playItem(track)
  expect(audioEl.src).toContain('/api/audio/preview?')
  audioEl.pause(); audioEl.removeAttribute('src')
  store.getState().togglePlay()
  expect(audioEl.src).toContain('/api/audio/preview?')
  vi.mocked(audioEl.canPlayType).mockReturnValue('probably')
})
it('stops at the end with repeat off, and wraps with repeat all', () => {
  store.getState().playItem(tracks[2], tracks)
  store.getState().nextTrack(true)
  expect(store.getState().queueIndex).toBe(2)
  expect(audioEl.paused).toBe(true)
  store.setState({ repeatMode: 'all' })
  store.getState().nextTrack(true)
  expect(store.getState().queueIndex).toBe(0)
})
it('advances through duplicate track occurrences without jumping backwards', () => {
  store.getState().playItem(tracks[0], [tracks[0], tracks[1], tracks[0], tracks[2]])
  store.getState().nextTrack(); store.getState().nextTrack()
  expect(store.getState().queueIndex).toBe(2)
  store.getState().nextTrack()
  expect(store.getState().queueIndex).toBe(3)
})
it('repeat one replays on end but manual Next advances', () => {
  store.getState().playItem(tracks[0], tracks)
  store.setState({ repeatMode: 'one' })
  audioEl.currentTime = 29
  store.getState().nextTrack(true)
  expect(audioEl.currentTime).toBe(0)
  expect(store.getState().queueIndex).toBe(0)
  store.getState().nextTrack()
  expect(store.getState().queueIndex).toBe(1)
})
it('shuffle plays the remaining bag without repeating the current track', () => {
  store.getState().playItem(tracks[0], tracks)
  store.getState().toggleShuffle()
  store.getState().nextTrack()
  const first = store.getState().queueIndex
  store.getState().nextTrack()
  expect(new Set([0, first, store.getState().queueIndex]).size).toBe(3)
  store.getState().nextTrack(true)
  expect(audioEl.paused).toBe(true)
})
it('reordering and removing queued items preserves the currently playing occurrence', () => {
  store.getState().playItem(tracks[1], tracks)
  store.getState().moveQueue(1, 2)
  expect(store.getState().queueIndex).toBe(2)
  store.getState().removeFromQueue(0)
  expect(store.getState().queueIndex).toBe(1)
  expect(store.getState().currentTrack?.id).toBe('b')
})
it('persists playback preferences but never persists autoplay', () => {
  store.getState().playItem(tracks[0], tracks)
  store.getState().setVolume(.4); store.getState().toggleRepeat()
  const saved = JSON.parse(localStorage.getItem('musify-player')!)
  expect(saved.volume).toBe(.4)
  expect(saved.repeatMode).toBe('all')
  expect(saved.queue).toHaveLength(3)
  expect(saved.isPlaying).toBeUndefined()
})
it('reports autoplay rejection instead of an unhandled rejection', async () => {
  vi.mocked(audioEl.play).mockRejectedValueOnce(new DOMException('Blocked', 'NotAllowedError'))
  store.getState().playItem(tracks[0], tracks)
  await Promise.resolve(); await Promise.resolve()
  expect(store.getState().error).toContain('Press Play')
  expect(store.getState().isPlaying).toBe(false)
})
