import { useEffect, useState } from 'react'
import { useAppStore, usePlayerStore } from '@/store'
import { searchItunes } from '@/services/itunes'
import TrackList from '@/components/TrackList'
import { ErrorMessage } from './HomeView'
export default function CollectionView() {
  const s = useAppStore()
  const tracks = s.collectionTracks
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const meta = s.collectionMeta
  useEffect(() => {
    setError(null)
    if (!meta?.query || tracks.length) return
    const abort = new AbortController()
    useAppStore.getState().setCollectionLoading(true)
    searchItunes(meta.query, 30, abort.signal).then(data => {
      if (!abort.signal.aborted) useAppStore.setState({ collectionTracks: data })
    }).catch(err => { if (!abort.signal.aborted) setError(err instanceof Error ? err.message : 'Could not load collection') })
      .finally(() => { if (!abort.signal.aborted) useAppStore.getState().setCollectionLoading(false) })
    return () => abort.abort()
  }, [meta, attempt])
  if (!s.collectionMeta) return <div className="page empty-state">Choose a collection from Home.</div>
  return <div className="page"><header className="collection-header"><div className="collection-cover">{s.collectionMeta.emoji || '♫'}</div><div><p className="eyebrow">Discovery collection</p><h1>{s.collectionMeta.title}</h1><p className="text-tx3">{s.collectionMeta.subtitle || tracks.length + ' tracks'}</p></div></header>
    <div className="action-row mb-5"><button className="primary-button" disabled={!tracks.length} onClick={() => usePlayerStore.getState().playItem(tracks[0], tracks)}>Play collection</button><button className="secondary-button" disabled={!tracks.length} onClick={() => s.createPlaylist(s.collectionMeta!.title, tracks)}>Save playlist</button></div>
    {error ? <ErrorMessage message={error} retry={() => setAttempt(n => n + 1)} /> : <TrackList tracks={tracks} loading={s.collectionLoading} />}
  </div>
}
