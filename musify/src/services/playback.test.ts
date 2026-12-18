import { expect, it, vi } from 'vitest'
import type { Track } from '@/types'
import { playbackUrl } from './playback'

const track: Track = { id: '1', title: 'Preview', artist: 'Artist', album: '', art: '', duration: 30,
  preview: 'https://audio-ssl.itunes.apple.com/itunes-assets/AudioPreview123/test/preview.m4a' }
it('uses the API MP3 endpoint when the browser cannot decode AAC', () => {
  const url = playbackUrl(track, { canPlayType: () => '' })
  expect(url).toContain('/api/audio/preview?')
  expect(new URL(url, location.origin).searchParams.get('url')).toBe(track.preview)
})
it('keeps direct playback for browsers with AAC support', () => {
  expect(playbackUrl(track, { canPlayType: () => 'probably' })).toBe(track.preview)
})
it('does not send MP3 or unrelated hosts through the converter', () => {
  const audio = { canPlayType: vi.fn(() => '' as const) }
  for (const preview of ['https://example.test/music.mp3', 'https://example.test/music.m4a']) {
    expect(playbackUrl({ ...track, preview }, audio)).toBe(preview)
  }
})
