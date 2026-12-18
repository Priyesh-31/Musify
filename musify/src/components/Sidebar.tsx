import { useAppStore } from '@/store'
import type { ViewId } from '@/types'
import Logo from './Logo'
const nav: { id: ViewId; label: string; icon: string }[] = [
  { id: 'home', label: 'Home', icon: '⌂' }, { id: 'search', label: 'Search', icon: '⌕' },
  { id: 'charts', label: 'Discover', icon: '◈' }, { id: 'liked', label: 'Liked Songs', icon: '♥' },
  { id: 'recent', label: 'Recently Played', icon: '◷' },
]
export default function Sidebar() {
  const s = useAppStore()
  return <aside className="sidebar-inner">
    <button className="brand" onClick={() => s.setView('home')}><Logo /><span>Musi<span className="text-accent">fy</span></span></button>
    <nav aria-label="Main navigation">{nav.map(n => <button key={n.id} className={'nav-btn ' + (s.view === n.id ? 'active' : '')} aria-current={s.view === n.id ? 'page' : undefined} onClick={() => s.setView(n.id)}><span aria-hidden="true">{n.icon}</span>{n.label}{n.id === 'liked' && <span className="ml-auto text-xs">{s.likedIds.length}</span>}</button>)}</nav>
    <div className="sidebar-label">Your playlists</div>
    <button className="nav-btn text-accent" onClick={() => useAppStore.setState({ modal: 'playlist', sidebarOpen: false })}>＋ New Playlist</button>
    <div className="sidebar-playlists">{s.playlists.length === 0 && <p className="text-sm text-tx3 px-3 py-4">A place for every mood. Create your first playlist.</p>}
      {s.playlists.map(p => <button key={p.id} className={'nav-btn ' + (s.view === 'playlist' && s.activePlaylistId === p.id ? 'active' : '')} onClick={() => void s.openPlaylist(p.id)}><span aria-hidden="true">♫</span><span className="truncate">{p.name}</span></button>)}
      {s.playlistOffset !== null && <button className="text-button" onClick={() => void s.loadMorePlaylists()}>Load more</button>}
    </div>
    <button className="sync-indicator" onClick={() => s.setView('activity')}>{s.syncStatus === 'synced' ? '✓ Synced' : s.syncStatus === 'syncing' ? 'Syncing…' : s.syncStatus === 'attention' ? 'Sync needs attention' : s.syncStatus === 'offline' ? 'Saved locally · offline' : 'Saved on this device'}{s.user && s.pending.length > 0 && <small>{s.pending.length} pending changes</small>}</button>
    <button className="profile-button" onClick={() => s.setView('settings')}><span className="avatar">{s.user?.name.slice(0, 1).toUpperCase() || 'G'}</span><span><strong>{s.user?.name || 'Guest listener'}</strong><small>{s.user ? 'Account & settings' : 'Sign in to sync'}</small></span><span aria-hidden="true">⚙</span></button>
  </aside>
}
