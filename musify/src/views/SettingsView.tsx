import { useState } from 'react'
import { useAppStore, usePlayerStore } from '@/store'
import { api, fetchPlaylist } from '@/services/libraryApi'
import { readLocal, writeLocal } from '@/services/storage'
import Modal from '@/components/Modal'
import type { SavedPlaylist, Track } from '@/types'
export const defaultSettings = { country: 'IN', explicit: false, accessible: false }
export function applySettings() {
  document.documentElement.classList.toggle('accessible', readLocal('musify-settings', defaultSettings).accessible)
}
function download(data: unknown) {
  const url = URL.createObjectURL(new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' }))
  const a = document.createElement('a'); a.href = url; a.download = 'musify-library.json'; a.click()
  setTimeout(() => URL.revokeObjectURL(url), 1000)
}
export default function SettingsView() {
  const s = useAppStore(), player = usePlayerStore()
  const [settings, setSettings] = useState(() => readLocal('musify-settings', defaultSettings))
  const [deleting, setDeleting] = useState(false), [error, setError] = useState(''), [busy, setBusy] = useState(false)
  const exportLocal = () => download({ version: 2, owner: s.owner, likes: Object.values(s.likedTracks), recents: s.recentTracks, playlists: s.playlists, pendingChanges: s.pending })
  const change = (patch: Partial<typeof defaultSettings>) => {
    const next = { ...settings, ...patch }
    try { writeLocal('musify-settings', next); setSettings(next); applySettings() }
    catch { s.showToast('Settings could not be saved on this device') }
  }
  const exportData = async () => {
    setBusy(true); setError('')
    try {
      if (!s.user) { download({ likes: Object.values(s.likedTracks), recents: s.recentTracks, playlists: s.playlists }); return }
      if (s.pending.length) throw new Error('Sync pending changes before exporting the account, or use Export local backup to save them now.')
      const result: { user: typeof s.user; likes: unknown[]; recents: unknown[]; playlists: SavedPlaylist[] } = { user: s.user, likes: [], recents: [], playlists: [] }
      let offset: number | null = 0
      while (offset !== null) {
        const page: { likes: unknown[]; recents: unknown[]; playlists: SavedPlaylist[]; nextOffset: number | null } = await api('/auth/export?offset=' + offset)
        result.likes.push(...page.likes); result.recents.push(...page.recents); result.playlists.push(...page.playlists); offset = page.nextOffset
      }
      for (const p of result.playlists) {
        let offset: number | null = 0; const tracks: Track[] = []
        while (offset !== null) { const page = await fetchPlaylist(p.id, offset); tracks.push(...page.playlist.tracks); offset = page.nextOffset }
        p.tracks = tracks
      }
      download(result)
    } catch (err) { setError(err instanceof Error ? err.message : 'Export failed') }
    finally { setBusy(false) }
  }
  return <div className="page settings-page"><h1>Account & settings</h1><section className="settings-card"><h2>{s.user ? s.user.name : 'Your music, wherever you are'}</h2><p className="text-tx2">{s.user?.email || 'Guest libraries stay in this browser. Sign in for cross-device sync.'}</p><div className="action-row mt-4">{s.user ? <><button className="secondary-button" disabled={busy} onClick={async () => { setBusy(true); setError(''); try { await s.sync(); if (useAppStore.getState().pending.length) throw new Error('Sync pending changes or discard them in Activity before signing out.'); await api('/auth/logout', { method: 'POST' }); await s.setAccount(null) } catch (err) { setError(err instanceof Error ? err.message : 'Sign out failed') } finally { setBusy(false) } }}>Sign out</button><button className="secondary-button" onClick={s.importGuest}>Import guest library</button></> : <button className="primary-button" onClick={() => useAppStore.setState({ modal: 'auth' })}>Sign in / Create account</button>}</div><p className="text-sm text-tx3 mt-4">{s.syncError || (s.user ? 'Your session uses a secure HTTP-only cookie.' : 'You can still create playlists and save favourites locally.')}</p>
      {s.user && s.syncStatus === 'attention' && <button className="text-button" onClick={() => useAppStore.setState({ modal: 'auth' })}>Sign in again</button>}
    </section>
    <section className="settings-card form-stack"><h2>Listening preferences</h2>
      <label>Music region<select value={settings.country} onChange={e => change({ country: e.target.value })}><option value="IN">India</option><option value="US">United States</option><option value="GB">United Kingdom</option></select></label>
      <label className="checkbox-label"><input type="checkbox" checked={settings.explicit} onChange={e => change({ explicit: e.target.checked })} />Allow explicit music in search results</label>
      <label className="checkbox-label"><input type="checkbox" checked={settings.accessible} onChange={e => change({ accessible: e.target.checked })} />Larger text and higher contrast</label>
      <label>Sleep timer<select value={player.sleepUntil ? 'active' : '0'} onChange={e => player.setSleep(Number(e.target.value))}>{player.sleepUntil && <option value="active">Stops at {new Date(player.sleepUntil).toLocaleTimeString()}</option>}<option value="0">Off</option><option value="15">15 minutes</option><option value="30">30 minutes</option><option value="60">60 minutes</option></select></label>
      <p className="text-sm text-tx3">Region and content preferences apply to your next search. The provider supplies explicit-content labels.</p>
    </section>
    <section className="settings-card"><h2>Your data</h2><p className="text-tx2 mb-4">Export your library as JSON. Account deletion removes your account, sessions, likes, playlists and listening history.</p><div className="action-row"><button className="secondary-button" disabled={busy} onClick={() => void exportData()}>{busy ? 'Please wait…' : 'Export library'}</button>{s.user && <button className="danger-button" onClick={() => setDeleting(true)}>Delete account</button>}</div>
      {s.user && <button className="text-button mt-3" onClick={exportLocal}>Export local backup (including pending changes)</button>}
      {error && <p role="alert" className="error-box mt-4">{error}</p>}
    </section>
    <section className="settings-card"><h2>Playback</h2><p className="text-tx2">iTunes provides previews, not full songs. Queue, volume, shuffle and repeat preferences survive refresh; playback resumes when you press Play.</p><p className="text-sm text-tx3 mt-3">Keyboard: Space play/pause · ← previous · → next · L like · S shuffle · R repeat · M mute</p></section>
    {deleting && <Modal title="Permanently delete your account?" onClose={() => setDeleting(false)}><form className="form-stack" onSubmit={async e => {
      e.preventDefault(); const password = new FormData(e.currentTarget).get('password'); setBusy(true); setError('')
      try {
        await api('/auth/account', { method: 'DELETE', body: JSON.stringify({ password }) })
        localStorage.removeItem('musify-library-v2:' + s.owner)
        await s.setAccount(null); setDeleting(false); s.showToast('Account and personal data deleted')
      } catch (err) { setError(err instanceof Error ? err.message : 'Deletion failed') } finally { setBusy(false) }
    }}><p>This cannot be undone. Enter your password to confirm.</p><label>Password<input name="password" type="password" required autoComplete="current-password" /></label>{error && <p className="error-box" role="alert">{error}</p>}<button className="danger-button" disabled={busy}>Delete my account and data</button></form></Modal>}
  </div>
}
export function ActivityView() {
  const s = useAppStore()
  const [confirm, setConfirm] = useState(false)
  return <div className="page"><h1>Library activity</h1><section className="settings-card"><h2>{s.syncStatus === 'synced' ? 'Everything is synced' : s.user ? 'Sync status' : 'Saved on this device'}</h2><p className="text-tx2">{s.syncError || (s.user ? s.pending.length + ' changes waiting to sync.' : 'Sign in from settings to use your library across devices.')}</p><div className="action-row mt-4">{s.user && <button className="primary-button" disabled={s.syncStatus === 'syncing'} onClick={() => void s.sync()}>Retry sync</button>}{s.syncStatus === 'attention' && <button className="secondary-button" onClick={() => useAppStore.setState({ modal: 'auth' })}>Sign in</button>}{s.user && s.pending.length > 0 && <button className="secondary-button" disabled={s.syncStatus === 'syncing'} onClick={() => setConfirm(true)}>Discard pending changes</button>}</div></section>
    {s.user && s.pending.length > 0 && <section className="settings-card"><h2>Pending changes</h2><ul>{s.pending.slice(0, 50).map(p => <li className="py-2 text-tx2" key={p.id}>{p.path.includes('likes') ? 'Favourite update' : p.path.includes('recents') ? 'Listening history' : 'Playlist update'}</li>)}</ul>{s.pending.length > 50 && <p>{s.pending.length - 50} more changes</p>}</section>}
    <section className="settings-card"><h2>Your listening</h2><p>{s.recentTracks.length} plays in the loaded history · {new Set(s.recentTracks.map(t => t.artist)).size} artists</p><p className="text-sm text-tx3 mt-2">These totals cover the history loaded on this device.</p></section>
    {confirm && <Modal title="Discard unsynced changes?" onClose={() => setConfirm(false)}><p className="mb-4">Your pending local changes will be replaced by the server library. Export your library first if you want a copy.</p><div className="action-row"><button className="secondary-button" onClick={() => setConfirm(false)}>Cancel</button><button className="danger-button" onClick={() => { void s.discardPending(); setConfirm(false) }}>Discard changes</button></div></Modal>}
  </div>
}
