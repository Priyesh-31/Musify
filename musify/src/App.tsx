import { useEffect, useLayoutEffect } from 'react'
import { connectNavigation } from '@/services/navigation'
import { useAppStore } from '@/store'
import { useKeyboard } from '@/hooks'
import Sidebar from '@/components/Sidebar'
import PlayerBar from '@/components/PlayerBar'
import Toast from '@/components/Toast'
import AppDialogs from '@/components/AppDialogs'
import QueueDrawer from '@/components/QueueDrawer'
import HomeView from '@/views/HomeView'
import SearchView from '@/views/SearchView'
import ChartsView from '@/views/ChartsView'
import CollectionView from '@/views/CollectionView'
import LyricsView from '@/views/LyricsView'
import PlaylistView from '@/views/PlaylistView'
import SettingsView, { ActivityView, applySettings } from '@/views/SettingsView'
import { LikedView, RecentView } from '@/views/LibraryViews'
export default function App() {
  const s = useAppStore()
  useLayoutEffect(connectNavigation, [])
  useKeyboard()
  useEffect(() => {
    applySettings(); void useAppStore.getState().hydrateLibrary()
    const sync = () => { void useAppStore.getState().hydrateLibrary() }
    const visible = () => { if (document.visibilityState === 'visible') sync() }
    window.addEventListener('online', sync); document.addEventListener('visibilitychange', visible)
    return () => { window.removeEventListener('online', sync); document.removeEventListener('visibilitychange', visible) }
  }, [])
  return <div className="app-shell">
    <a className="skip-link" href="#main-scroll">Skip to content</a>
    <header className="mobile-header"><button className="icon-button" aria-label="Open navigation" aria-expanded={s.sidebarOpen} onClick={() => useAppStore.setState({ sidebarOpen: !s.sidebarOpen })}>☰</button><strong>Musi<span className="text-accent">fy</span></strong><button className="icon-button" aria-label="Settings" onClick={() => s.setView('settings')}>⚙</button></header>
    <div className="app-content">
      {s.sidebarOpen && <button className="sidebar-backdrop" aria-label="Close navigation" onClick={() => useAppStore.setState({ sidebarOpen: false })} />}
      <div className={'sidebar-shell ' + (s.sidebarOpen ? 'open' : '')}><Sidebar /></div>
      <main id="main-scroll" tabIndex={-1}>
        {s.view === 'home' && <HomeView />}{s.view === 'search' && <SearchView />}{s.view === 'charts' && <ChartsView />}
        {s.view === 'liked' && <LikedView />}{s.view === 'recent' && <RecentView />}{s.view === 'collection' && <CollectionView />}
        {s.view === 'playlist' && <PlaylistView key={s.activePlaylistId} />}{s.view === 'settings' && <SettingsView />}{s.view === 'activity' && <ActivityView />}
        {s.view === 'lyrics' && <LyricsView />}
      </main>
    </div>
    <PlayerBar />
    <nav className="mobile-nav" aria-label="Mobile navigation"><button className={s.view === 'home' ? 'active' : ''} onClick={() => s.setView('home')}>Home</button><button className={s.view === 'search' ? 'active' : ''} onClick={() => s.setView('search')}>Search</button><button className={s.view === 'liked' ? 'active' : ''} onClick={() => s.setView('liked')}>Favourites</button><button onClick={() => useAppStore.setState({ sidebarOpen: true })}>Library</button></nav>
    <div className="toast-container" role="status" aria-live="polite"><Toast /></div>
    {s.modal && <AppDialogs key={s.modal} />}{s.queueOpen && <QueueDrawer />}
  </div>
}
