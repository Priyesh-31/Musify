import { useEffect, useMemo, useRef, useState } from 'react'
import { useAppStore, usePlayerStore } from '@/store'
import { useLyrics } from '@/hooks/lyrics'
import { activeLyricLine, canSyncLyrics, parseLrc } from '@/services/lyrics'
import { fmtTime } from '@/utils'

export default function LyricsView() {
  const { currentTrack: track, progress, duration, seekTo } = usePlayerStore()
  const { lyrics, loading, error, retry } = useLyrics(track)
  const lines = useMemo(() => parseLrc(lyrics?.syncedLyrics || null), [lyrics?.syncedLyrics])
  const synced = !!track && !!lyrics && lines.length > 0 && canSyncLyrics(track, duration, lyrics)
  const active = synced ? activeLyricLine(lines, progress) : -1
  const [follow, setFollow] = useState(true)
  const scrollRef = useRef<HTMLDivElement>(null)
  const activeRef = useRef<HTMLLIElement>(null)
  useEffect(() => { setFollow(true); scrollRef.current?.scrollTo(0, 0) }, [track?.id])
  useEffect(() => {
    const container = scrollRef.current, line = activeRef.current
    if (!follow || !synced || !container || !line) return
    container.scrollTo({ top: container.scrollTop + line.getBoundingClientRect().top - container.getBoundingClientRect().top - container.clientHeight * .4,
      behavior: matchMedia('(prefers-reduced-motion: reduce)').matches ? 'auto' : 'smooth' })
  }, [active, follow, synced])

  if (!track) return <div className="page empty-state"><h1>Lyrics</h1><h2>Your song, every word</h2><p>Play a song, then open Lyrics to follow along.</p><button className="primary-button" onClick={() => useAppStore.getState().setView('search')}>Find a song</button></div>
  const plain = lyrics?.plainLyrics?.trim() || lines.map(line => line.text).join('\n')
  return <section className="page lyrics-page" aria-label="Song lyrics">
    <header className="lyrics-header">
      <div className="lyrics-track">{track.art && <img src={track.art} alt="" />}<div><p className="eyebrow">Lyrics</p><h1>{track.title}</h1><p className="text-tx3">{track.artist}</p></div></div>
      {lyrics && !lyrics.instrumental && <div className="lyrics-mode"><span>{synced ? 'Synced lyrics' : 'Full lyrics'}</span>{synced && <button className={'chip ' + (follow ? 'active' : '')} aria-pressed={follow} onClick={() => setFollow(value => !value)}>Follow lyrics</button>}</div>}
      {lyrics && !lyrics.instrumental && !synced && <p className="lyrics-note">{track.source === 'itunes' ? 'Preview timing is unavailable. Scroll to read along.' : 'Read along while you listen. Synced timing is unavailable for this recording.'}</p>}
    </header>
    <div className="lyrics-scroll" ref={scrollRef} tabIndex={0} aria-label="Lyrics text" onWheel={() => setFollow(false)} onTouchStart={() => setFollow(false)} onKeyDown={event => { if (['ArrowDown', 'ArrowUp', 'PageDown', 'PageUp', 'Home', 'End'].includes(event.key)) setFollow(false) }} aria-busy={loading}>
      {loading ? <p className="lyrics-message" role="status">Finding lyrics for this song…</p>
        : error ? <div className="error-box" role="alert"><p>{error}</p><button className="text-button" onClick={retry}>Retry lyrics</button></div>
        : !lyrics ? <div className="lyrics-message"><h2>No lyrics found for this recording</h2><p>Try another song. Lyrics availability varies by artist and release.</p></div>
        : lyrics.instrumental ? <div className="lyrics-message"><h2>Instrumental</h2><p>This recording has no sung lyrics.</p></div>
        : synced ? <ol className="lyrics-lines" aria-label="Timed lyrics">{lines.map((line, index) => <li key={index} ref={index === active ? activeRef : undefined} className={index === active ? 'active' : ''} aria-current={index === active ? 'true' : undefined}><button onClick={() => { seekTo(line.time); setFollow(true) }} title={'Seek to ' + fmtTime(line.time)}>{line.text || '♪'}</button></li>)}</ol>
        : <p className="lyrics-plain" dir="auto">{plain}</p>}
    </div>
    <footer className="lyrics-credit">Lyrics provided by <a href="https://lrclib.net" target="_blank" rel="noreferrer">LRCLIB ↗</a></footer>
  </section>
}
