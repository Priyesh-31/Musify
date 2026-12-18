import { useAppStore } from '@/store'
import { CHART_GENRES } from '@/data/static'
import type { CollectionMeta, Track, ViewId } from '@/types'

interface PageState {
  view: ViewId
  activePlaylistId: string | null
  collectionMeta: CollectionMeta | null
  collectionTracks: Track[]
  searchQuery: string
  homeGenre: string
  chartIndex: number
}
interface HistoryEntry { version: 1; url: string; page: PageState; scroll: number }
const views: ViewId[] = ['home', 'search', 'charts', 'liked', 'recent', 'settings', 'activity', 'lyrics']
function currentPage(): PageState {
  const s = useAppStore.getState()
  return { view: s.view, activePlaylistId: s.activePlaylistId, searchQuery: s.searchQuery, homeGenre: s.homeGenre, chartIndex: s.chartIndex,
    collectionMeta: s.view === 'collection' ? s.collectionMeta : null, collectionTracks: s.view === 'collection' ? s.collectionTracks : [] }
}
function pageUrl(p: PageState) {
  const params = new URLSearchParams()
  if (p.view === 'search' && p.searchQuery) params.set('q', p.searchQuery)
  if (p.view === 'home' && p.homeGenre !== 'Pop') params.set('genre', p.homeGenre)
  if (p.view === 'charts' && p.chartIndex) params.set('genre', String(p.chartIndex))
  if (p.view === 'collection' && p.collectionMeta) {
    params.set('q', p.collectionMeta.query || p.collectionMeta.title)
    params.set('title', p.collectionMeta.title)
    if (p.collectionMeta.emoji) params.set('emoji', p.collectionMeta.emoji)
  }
  const path = p.view === 'home' ? '/' : p.view === 'playlist' ? '/playlist/' + encodeURIComponent(p.activePlaylistId || '') : '/' + p.view
  return path + (params.size ? '?' + params : '')
}
function readLocation(): PageState {
  const url = new URL(location.href), parts = url.pathname.split('/').filter(Boolean)
  const view = parts[0] as ViewId
  const p: PageState = { view: views.includes(view) ? view : 'home', activePlaylistId: null, collectionMeta: null, collectionTracks: [], searchQuery: '', homeGenre: 'Pop', chartIndex: 0 }
  if (view === 'playlist' && parts[1]) {
    try { p.activePlaylistId = decodeURIComponent(parts[1]); p.view = 'playlist' } catch { /* Invalid URL: use Home. */ }
  }
  if (view === 'collection' && url.searchParams.get('q')) {
    p.view = 'collection'
    p.collectionMeta = { query: url.searchParams.get('q')!, title: url.searchParams.get('title') || url.searchParams.get('q')!, emoji: url.searchParams.get('emoji') || '♫' }
  }
  if (p.view === 'search') p.searchQuery = url.searchParams.get('q') || ''
  if (p.view === 'home') p.homeGenre = url.searchParams.get('genre') || 'Pop'
  const genre = Number(url.searchParams.get('genre'))
  if (p.view === 'charts' && Number.isInteger(genre) && genre >= 0 && genre < CHART_GENRES.length) p.chartIndex = genre
  return p
}
function pageIdentity(p: PageState) {
  return p.view + (p.view === 'playlist' ? ':' + p.activePlaylistId : p.view === 'collection' ? ':' + JSON.stringify(p.collectionMeta) : '')
}
function readEntry(): HistoryEntry {
  const saved = history.state?.musify as HistoryEntry | undefined
  if (saved?.version === 1 && saved.url === location.pathname + location.search) return saved
  const page = readLocation()
  return { version: 1, page, url: pageUrl(page), scroll: 0 }
}

// Keep page navigation in the same document so Back/Forward never recreate the audio player.
// Filter edits replace the current entry; visiting another page creates exactly one entry.
export function connectNavigation() {
  let entry = readEntry(), restoring = false
  let scrollTimer: ReturnType<typeof setTimeout> | undefined
  let cancelRestore = () => {}
  const oldRestoration = history.scrollRestoration
  history.scrollRestoration = 'manual'
  const replace = () => history.replaceState({ ...history.state, musify: entry }, '', entry.url)
  const restoreScroll = () => {
    cancelRestore()
    const main = document.getElementById('main-scroll')
    if (!main) return
    const target = entry.scroll
    restoring = true
    let frame = 0
    const stop = () => { restoring = false; cancelAnimationFrame(frame); observer.disconnect(); clearTimeout(timeout) }
    const apply = () => {
      main.scrollTop = target
      if (Math.abs(main.scrollTop - target) < 1) stop()
    }
    const observer = new MutationObserver(() => { cancelAnimationFrame(frame); frame = requestAnimationFrame(apply) })
    observer.observe(main, { childList: true, subtree: true })
    const timeout = setTimeout(stop, 5000)
    frame = requestAnimationFrame(apply)
    cancelRestore = stop
  }
  const applyPage = () => {
    useAppStore.setState({ ...entry.page, sidebarOpen: false, modal: null, queueOpen: false, collectionLoading: false })
    if (entry.page.view === 'playlist' && entry.page.activePlaylistId) void useAppStore.getState().openPlaylist(entry.page.activePlaylistId)
    restoreScroll()
  }
  replace()
  applyPage()
  let applyingHistory = false
  const unsubscribe = useAppStore.subscribe((s, previous) => {
    if (applyingHistory) return
    if (s.view === previous.view && s.activePlaylistId === previous.activePlaylistId && s.collectionMeta === previous.collectionMeta && s.collectionTracks === previous.collectionTracks && s.searchQuery === previous.searchQuery && s.homeGenre === previous.homeGenre && s.chartIndex === previous.chartIndex) return
    const page = currentPage(), url = pageUrl(page)
    if (pageIdentity(page) === pageIdentity(entry.page)) {
      entry = { ...entry, page, url }
      replace()
      return
    }
    clearTimeout(scrollTimer)
    entry.scroll = document.getElementById('main-scroll')?.scrollTop || 0
    replace()
    entry = { version: 1, page, url, scroll: 0 }
    history.pushState({ musify: entry }, '', url)
    restoreScroll()
  })
  const pop = () => {
    clearTimeout(scrollTimer)
    applyingHistory = true
    entry = readEntry()
    replace()
    applyPage()
    applyingHistory = false
  }
  const onScroll = (event: Event) => {
    if (restoring || !(event.target instanceof HTMLElement) || event.target.id !== 'main-scroll') return
    entry.scroll = event.target.scrollTop
    clearTimeout(scrollTimer)
    scrollTimer = setTimeout(replace, 150)
  }
  window.addEventListener('popstate', pop)
  document.addEventListener('scroll', onScroll, true)
  window.addEventListener('pagehide', replace)
  return () => {
    clearTimeout(scrollTimer); cancelRestore(); unsubscribe()
    window.removeEventListener('popstate', pop)
    document.removeEventListener('scroll', onScroll, true)
    window.removeEventListener('pagehide', replace)
    history.scrollRestoration = oldRestoration
  }
}
