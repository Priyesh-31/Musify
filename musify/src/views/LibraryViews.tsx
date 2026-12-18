import { useState } from 'react'
import { useAppStore, usePlayerStore } from '@/store'
import TrackList from '@/components/TrackList'
export function LikedView() {
  const s = useAppStore()
  const tracks = Object.values(s.likedTracks)
  return <div className="page"><header className="collection-header"><div className="collection-cover text-pink">♥</div><div><p className="eyebrow">Your collection</p><h1>Liked Songs</h1><p className="text-tx3">{tracks.length} songs loaded</p></div></header><div className="action-row mb-5"><button className="primary-button" disabled={!tracks.length} onClick={() => usePlayerStore.getState().playItem(tracks[0], tracks)}>Play loaded songs</button><button className="secondary-button" disabled={!tracks.length} onClick={() => s.createPlaylist('My favourites', tracks)}>Save as playlist</button></div><TrackList tracks={tracks} emptyMessage="Like a song to save it here" /><LoadMoreLibrary /></div>
}
export function RecentView() {
  const tracks = useAppStore(s => s.recentTracks)
  return <div className="page"><h1>Recently Played</h1><p className="text-tx3 mb-6">Every play has a place in your listening history.</p><TrackList tracks={tracks} emptyMessage="Play a song to start your history" /><LoadMoreLibrary /></div>
}
function LoadMoreLibrary() {
  const s = useAppStore(), [loading, setLoading] = useState(false)
  if (s.libraryOffset === null) return null
  return <button className="secondary-button mt-5" disabled={loading} onClick={async () => { setLoading(true); try { await s.loadMoreLibrary() } finally { setLoading(false) } }}>{loading ? 'Loading…' : 'Load more'}</button>
}
