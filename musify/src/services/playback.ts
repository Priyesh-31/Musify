import type { Track } from '@/types'
import { API_BASE } from './libraryApi'

export function playbackUrl(track: Track, audio: Pick<HTMLAudioElement, 'canPlayType'>): string {
  // Electron/Chromium builds without AAC support can still play MP3.
  if (/\.m4a(?:[?#]|$)/i.test(track.preview) && !audio.canPlayType('audio/mp4; codecs="mp4a.40.2"')) {
    const url = new URL(track.preview, location.origin)
    if (url.protocol === 'https:' && url.hostname === 'audio-ssl.itunes.apple.com') {
      return API_BASE + '/api/audio/preview?' + new URLSearchParams({ url: track.preview })
    }
  }
  return track.preview
}
