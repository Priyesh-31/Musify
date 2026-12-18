import { useEffect, useState } from 'react'
import type { Track } from '@/types'
import { fetchLyrics, lyricsKey, type Lyrics } from '@/services/lyrics'

export function useLyrics(track: Track | null) {
  const key = track ? lyricsKey(track) : ''
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useState<{ key: string; lyrics: Lyrics | null; loading: boolean; error: string | null }>({ key: '', lyrics: null, loading: false, error: null })
  useEffect(() => {
    if (!track) return
    const controller = new AbortController()
    setState({ key, lyrics: null, loading: true, error: null })
    fetchLyrics(track, controller.signal).then(lyrics => {
      if (!controller.signal.aborted) setState({ key, lyrics, loading: false, error: null })
    }).catch(error => {
      if (!controller.signal.aborted) setState({ key, lyrics: null, loading: false, error: error instanceof Error ? error.message : 'Lyrics could not be loaded. Please retry.' })
    })
    return () => controller.abort()
  }, [key, attempt])
  return { ...(state.key === key ? state : { lyrics: null, loading: !!track, error: null }), retry: () => setAttempt(n => n + 1) }
}
