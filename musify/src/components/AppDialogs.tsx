import { useState } from 'react'
import Modal from './Modal'
import { useAppStore } from '@/store'
import { api } from '@/services/libraryApi'
import type { User } from '@/types'

export default function AppDialogs() {
  const { modal, selectedTrack, playlists, createPlaylist, addPlaylistTrack, setAccount, playlistOffset, loadMorePlaylists } = useAppStore()
  const [register, setRegister] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const close = () => useAppStore.setState({ modal: null, selectedTrack: null })
  if (!modal) return null
  return <Modal title={modal === 'auth' ? (register ? 'Create your account' : 'Welcome back') : modal === 'playlist' ? 'Create playlist' : 'Add to playlist'} onClose={close}>
    {modal === 'auth' ? <form className="form-stack" onSubmit={async e => {
      e.preventDefault(); setBusy(true); setError('')
      const data = Object.fromEntries(new FormData(e.currentTarget))
      try { const result = await api<{ user: User }>('/auth/' + (register ? 'register' : 'login'), { method: 'POST', body: JSON.stringify(data) }); await setAccount(result.user) }
      catch (err) { setError(err instanceof Error ? err.message : 'Unable to sign in') }
      finally { setBusy(false) }
    }}>
      <p className="text-tx2">Sync your likes, playlists and listening history across devices.</p>
      {register && <label>Name<input name="name" required maxLength={80} autoComplete="name" /></label>}
      <label>Email<input name="email" type="email" required maxLength={254} autoComplete="email" /></label>
      <label>Password<input name="password" type="password" required minLength={12} maxLength={128} autoComplete={register ? 'new-password' : 'current-password'} /></label>
      <p className="text-sm text-tx3">Use at least 12 characters.</p>
      {error && <p role="alert" className="error-box">{error}</p>}
      <button className="primary-button" disabled={busy}>{busy ? 'Please wait…' : register ? 'Create account' : 'Sign in'}</button>
      <button type="button" className="text-button" onClick={() => { setRegister(!register); setError('') }}>{register ? 'Already have an account? Sign in' : 'New to Musify? Create an account'}</button>
    </form> : modal === 'playlist' ? <form className="form-stack" onSubmit={e => {
      e.preventDefault(); const data = new FormData(e.currentTarget)
      createPlaylist(String(data.get('name')).trim(), selectedTrack ? [selectedTrack] : [], String(data.get('description')), String(data.get('cover')))
    }}>
      <label>Name<input name="name" required pattern=".*\S.*" maxLength={80} placeholder="Late night discoveries" /></label>
      <label>Description<textarea name="description" maxLength={500} /></label>
      <label>Cover image URL<input name="cover" type="url" pattern="https://.*" placeholder="https://…" /></label>
      <p className="text-sm text-tx3">Leave the cover blank to use the first track’s artwork.</p>
      <button className="primary-button">Create playlist</button>
    </form> : <div className="form-stack">
      <p className="text-tx2">{selectedTrack?.title}</p>
      {playlists.length === 0 && <p>No playlists yet. Create your first one below.</p>}
      {playlists.map(p => <button className="playlist-choice" key={p.id} onClick={() => { if (selectedTrack) addPlaylistTrack(p.id, selectedTrack); close() }}>{p.name}<span>{p.trackCount} tracks</span></button>)}
      {playlistOffset !== null && <button className="text-button" onClick={() => void loadMorePlaylists()}>Load more playlists</button>}
      <button className="primary-button" onClick={() => useAppStore.setState({ modal: 'playlist' })}>New playlist</button>
    </div>}
  </Modal>
}
