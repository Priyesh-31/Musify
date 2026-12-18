import { useState, useRef, useEffect } from 'react'
import { usePlayerStore, useAppStore } from '@/store'
import { searchItunes } from '@/services/itunes'
import { useCatalog } from '@/hooks'
import TrackList from '@/components/TrackList'
import TrackCard from '@/components/TrackCard'
import { MOODS, FEATURED_ARTISTS, MADE_FOR_YOU } from '@/data/static'
const genres = ['Pop', 'Electronic', 'Hip-Hop', 'Rock', 'Bollywood', 'Punjabi', 'Tamil']
export default function HomeView() {
  const s = useAppStore(), playItem = usePlayerStore(p => p.playItem)
  const genre = s.homeGenre
  const setGenre = (homeGenre: string) => useAppStore.setState({ homeGenre })
  const trending = useCatalog(genre + ' hits', 12)
  const releases = useCatalog('new music ' + new Date().getFullYear(), 30)
  const seed = Object.values(s.likedTracks)[0]
  const recommendations = useCatalog(seed?.genre || seed?.artist || 'indie discovery', 10)
  const [busy, setBusy] = useState(false)
  const collectionRequest = useRef<AbortController>()
  useEffect(() => () => collectionRequest.current?.abort(), [])
  const openCollection = async (title: string, query: string, emoji = '♫') => {
    collectionRequest.current?.abort()
    const abort = new AbortController(); collectionRequest.current = abort
    s.setCollectionLoading(true)
    try { const tracks = await searchItunes(query, 30, abort.signal); if (!abort.signal.aborted) s.setCollection(tracks, { title, emoji, query }) }
    catch (err) { if (!abort.signal.aborted) s.showToast(err instanceof Error ? err.message : 'Could not load collection') }
    finally { if (!abort.signal.aborted) s.setCollectionLoading(false) }
  }
  const hero = async (save = false) => {
    setBusy(true)
    try {
      const tracks = await searchItunes('electronic chill ambient', 20)
      if (!tracks.length) { s.showToast('No tracks available. Try another mix.'); return }
      if (save) s.createPlaylist('Midnight Frequencies', tracks, 'Electronic beats for late-night sessions and deep focus.')
      else playItem(tracks[0], tracks)
    } catch (err) { s.showToast(err instanceof Error ? err.message : 'Could not load mix') }
    finally { setBusy(false) }
  }
  const fresh = releases.tracks.filter(t => t.releaseDate && Date.parse(t.releaseDate) >= Date.now() - 120 * 86400000 && Date.parse(t.releaseDate) <= Date.now())
  return <div className="page home-page">
    <header className="home-toolbar"><button className="search-trigger" onClick={() => s.setView('search')}>⌕ <span>Search songs, artists, albums</span></button><button className="icon-button" aria-label="Library activity" onClick={() => s.setView('activity')}>◷</button><button className="avatar" aria-label="Account settings" onClick={() => s.setView('settings')}>{s.user?.name.slice(0, 1) || 'G'}</button></header>
    <section className="hero"><div className="hero-orbit" aria-hidden="true">♫</div><div className="hero-copy"><p className="eyebrow">Your soundtrack after dark</p><h1>Midnight<br />Frequencies</h1><p>Electronic beats for late-night sessions and deep focus.</p><div className="action-row"><button className="primary-button" disabled={busy} onClick={() => void hero()}>{busy ? 'Loading…' : '▶ Play mix'}</button><button className="secondary-button" disabled={busy} onClick={() => void hero(true)}>＋ Save playlist</button></div></div></section>
    <Section title="Find your mood"><div className="mood-grid">{MOODS.map(m => <button key={m.name} className="mood-card text-left" style={{ background: m.color }} onClick={() => void openCollection(m.name, m.query, m.emoji)}><span className="text-2xl block mb-2">{m.emoji}</span><strong>{m.name}</strong><span className="text-xs text-tx3 block mt-1">Explore the mix</span></button>)}</div></Section>
    <Section title="Featured artists"><div className="artist-strip">{FEATURED_ARTISTS.map(a => <button key={a.name} onClick={() => void openCollection(a.name, a.query, a.emoji)}><span className="artist-avatar">{a.emoji}</span><strong>{a.name}</strong><small>{a.genre}</small></button>)}</div></Section>
    <Section title="Explore by genre"><div className="action-row mb-4">{genres.map(g => <button key={g} className={'chip ' + (genre === g ? 'active' : '')} onClick={() => setGenre(g)}>{g}</button>)}</div>{trending.error ? <ErrorMessage message={trending.error} retry={trending.retry} /> : <TrackList tracks={trending.tracks} loading={trending.loading} />}</Section>
    <Section title={seed ? 'For your taste' : 'Something different'}><p className="text-sm text-tx3 mb-4">{seed ? 'Because you like ' + (seed.genre || seed.artist) : 'Like a song to help shape your recommendations.'}</p>{recommendations.error ? <ErrorMessage message={recommendations.error} retry={recommendations.retry} /> : <div className="album-grid">{recommendations.tracks.slice(0, 6).map(t => <TrackCard key={t.id} track={t} queue={recommendations.tracks} />)}</div>}</Section>
    <Section title="Recent releases"><p className="text-sm text-tx3 mb-4">Released in the last 120 days · availability varies by region.</p>{releases.error ? <ErrorMessage message={releases.error} retry={releases.retry} /> : releases.loading ? <p role="status">Loading releases…</p> : fresh.length ? <div className="album-grid">{fresh.slice(0, 6).map(t => <TrackCard key={t.id} track={t} queue={fresh} />)}</div> : <p className="text-tx3">No recent releases were returned by the provider. Explore an artist above.</p>}</Section>
    <Section title="Curated mixes"><div className="mix-grid">{MADE_FOR_YOU.map(m => <button key={m.name} className="mix-card" onClick={() => void openCollection(m.name, m.query, m.emoji)}><span className="text-3xl">{m.emoji}</span><strong>{m.name}</strong><small>{m.desc}</small></button>)}</div></Section>
    <p className="text-sm text-tx3 mt-8">iTunes tracks play licensed previews. Full playback requires music you own or a licensed streaming provider.</p>
  </div>
}
function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return <section className="home-section"><h2>{title}</h2>{children}</section>
}
export function ErrorMessage({ message, retry }: { message: string; retry: () => void }) {
  return <div className="error-box" role="alert"><p>{message}</p><button className="text-button" onClick={retry}>Try again</button></div>
}
