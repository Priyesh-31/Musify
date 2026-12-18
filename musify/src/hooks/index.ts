import { useEffect, useRef, useState, useCallback } from 'react'
import { usePlayerStore, useAppStore } from '@/store'
import { searchItunes } from '@/services/itunes'
import type { Track } from '@/types'

export function useKeyboard() {
  useEffect(() => {
    const handler = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement
      if (e.ctrlKey || e.metaKey || e.altKey || target.closest('input,textarea,select,button,a,[contenteditable],dialog')) return
      const player = usePlayerStore.getState()
      switch (e.code) {
        case 'Space': e.preventDefault(); player.togglePlay(); break
        case 'ArrowRight': e.preventDefault(); player.nextTrack(); break
        case 'ArrowLeft': e.preventDefault(); player.prevTrack(); break
      }
      switch (e.key.toLowerCase()) {
        case 's': player.toggleShuffle(); break
        case 'r': player.toggleRepeat(); break
        case 'm': player.toggleMute(); break
        case 'l': if (player.currentTrack) useAppStore.getState().toggleLike(player.currentTrack); break
      }
    }
    window.addEventListener('keydown', handler)
    return () => window.removeEventListener('keydown', handler)
  }, [])
}
export function useSearch(debounceMs = 350, initialQuery = '') {
  const [query, setQuery] = useState(initialQuery)
  const [results, setResults] = useState<Track[]>([])
  const [loading, setLoading] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const timer = useRef<ReturnType<typeof setTimeout>>()
  const controller = useRef<AbortController>()
  const version = useRef(0)
  const search = useCallback((q: string) => {
    setQuery(q); clearTimeout(timer.current); controller.current?.abort()
    const request = ++version.current
    setError(null); setResults([])
    if (!q.trim()) { setLoading(false); return }
    setLoading(true)
    const abort = new AbortController()
    controller.current = abort
    timer.current = setTimeout(async () => {
      try {
        const tracks = await searchItunes(q, 30, abort.signal)
        if (request === version.current) setResults(tracks)
      } catch (err) {
        if (request === version.current && !abort.signal.aborted) setError(err instanceof Error ? err.message : 'Search failed')
      } finally { if (request === version.current) setLoading(false) }
    }, debounceMs)
  }, [debounceMs])
  useEffect(() => { search(initialQuery) }, [initialQuery, search])
  useEffect(() => () => { version.current++; clearTimeout(timer.current); controller.current?.abort() }, [])
  return { query, results, loading, error, search }
}
export function useCatalog(query: string, limit = 20) {
  const [tracks, setTracks] = useState<Track[]>([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  useEffect(() => {
    const abort = new AbortController()
    setLoading(true); setError(null); setTracks([])
    searchItunes(query, limit, abort.signal).then(data => { if (!abort.signal.aborted) setTracks(data) })
      .catch(err => { if (!abort.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load music') })
      .finally(() => { if (!abort.signal.aborted) setLoading(false) })
    return () => abort.abort()
  }, [query, limit, attempt])
  return { tracks, loading, error, retry: () => setAttempt(n => n + 1) }
}
