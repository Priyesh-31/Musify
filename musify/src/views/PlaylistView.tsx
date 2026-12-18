import { useState } from 'react'
import { useAppStore, usePlayerStore } from '@/store'
import TrackRow from '@/components/TrackRow'
import Modal from '@/components/Modal'
export default function PlaylistView() {
  const s = useAppStore(), p = s.playlists.find(p => p.id === s.activePlaylistId)
  const [editing, setEditing] = useState(false), [deleting, setDeleting] = useState(false)
  if (!p) return <div className="page empty-state">{s.playlistLoading || !s.authReady ? 'Loading playlist…' : 'Playlist unavailable. Choose another playlist.'}</div>
  const move = (from: number, to: number) => {
    if (to < 0 || to >= p.tracks.length) return
    const tracks = [...p.tracks]; const [track] = tracks.splice(from, 1); tracks.splice(to, 0, track)
    s.reorderPlaylist(p.id, tracks)
  }
  return <div className="page">
    <header className="collection-header"><div className="collection-cover">{p.cover || p.tracks[0]?.art ? <img src={p.cover || p.tracks[0]?.art} alt="" /> : '♫'}</div><div className="min-w-0"><p className="eyebrow">Your playlist</p><h1>{p.name}</h1><p className="text-tx2 break-words">{p.description}</p><p className="text-sm text-tx3 mt-2">{p.trackCount} tracks</p></div></header>
    <div className="action-row">
      <button className="primary-button" disabled={!p.tracks.length} onClick={() => usePlayerStore.getState().playItem(p.tracks[0], p.tracks)}>Play</button>
      <button className="secondary-button" onClick={() => setEditing(true)}>Edit details</button>
      <button className="secondary-button" onClick={() => setDeleting(true)}>Delete</button>
      <button className="secondary-button" onClick={() => s.setView('search')}>Find songs</button>
    </div>
    {s.playlistLoading && <p role="status" className="text-tx2 py-4">Loading playlist…</p>}
    {!p.tracks.length && !s.playlistLoading && <div className="empty-state"><h2>Make it yours</h2><p>Find a song and use its ＋ button to add it here.</p><button className="primary-button" onClick={() => s.setView('search')}>Search music</button></div>}
    {p.tracks.map((track, i) => <div className="playlist-track" key={track.id} draggable={p.nextOffset === null} onDragStart={e => e.dataTransfer.setData('text/plain', String(i))} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); if (p.nextOffset === null) { const from = Number(e.dataTransfer.getData('text/plain')); if (Number.isInteger(from) && from >= 0 && from < p.tracks.length) move(from, i) } }}>
      <TrackRow track={track} index={i} queue={p.tracks} />
      <div className="playlist-track-controls"><button className="icon-button" disabled={i === 0 || p.nextOffset !== null} aria-label={'Move ' + track.title + ' up'} onClick={() => move(i, i - 1)}>↑</button><button className="icon-button" disabled={i === p.tracks.length - 1 || p.nextOffset !== null} aria-label={'Move ' + track.title + ' down'} onClick={() => move(i, i + 1)}>↓</button><button className="icon-button" aria-label={'Remove ' + track.title + ' from playlist'} onClick={() => s.removePlaylistTrack(p.id, track.id)}>✕</button></div>
    </div>)}
    {p.nextOffset != null && <button className="secondary-button mt-4" onClick={() => void s.openPlaylist(p.id, true)}>Load more tracks</button>}
    {p.nextOffset != null && <p className="text-sm text-tx3 mt-2">Load all tracks before reordering.</p>}
    {editing && <Modal title="Edit playlist" onClose={() => setEditing(false)}><form className="form-stack" onSubmit={e => { e.preventDefault(); const data = new FormData(e.currentTarget); s.editPlaylist(p.id, { name: String(data.get('name')).trim(), description: String(data.get('description')), cover: String(data.get('cover')) }); setEditing(false) }}>
      <label>Name<input name="name" defaultValue={p.name} required pattern=".*\S.*" maxLength={80} /></label><label>Description<textarea name="description" defaultValue={p.description} maxLength={500} /></label><label>Cover image URL<input name="cover" defaultValue={p.cover} type="url" pattern="https://.*" /></label><button className="primary-button">Save changes</button>
    </form></Modal>}
    {deleting && <Modal title="Delete playlist?" onClose={() => setDeleting(false)}><p className="mb-5">Delete “{p.name}” from your library?</p><div className="action-row"><button className="secondary-button" onClick={() => setDeleting(false)}>Cancel</button><button className="danger-button" onClick={() => s.deletePlaylist(p.id)}>Delete playlist</button></div></Modal>}
  </div>
}
