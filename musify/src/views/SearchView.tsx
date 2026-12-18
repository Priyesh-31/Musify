import { useSearch } from '@/hooks'
import { useAppStore } from '@/store'
import TrackList from '@/components/TrackList'
import { SEARCH_GENRES } from '@/data/static'
import { ErrorMessage } from './HomeView'
export default function SearchView() {
  const savedQuery = useAppStore(s => s.searchQuery)
  const { query, results, loading, error, search: retrySearch } = useSearch(350, savedQuery)
  const search = (searchQuery: string) => useAppStore.setState({ searchQuery })
  return <div className="page"><h1>Find your next favourite</h1><label className="search-label"><span className="sr-only">Search songs, artists or albums</span><input className="search-input" type="search" placeholder="Artists, songs, albums…" value={savedQuery} autoFocus onChange={e => search(e.target.value)} /></label>
    <div className="action-row mb-6">{SEARCH_GENRES.map(g => <button className="chip" key={g} onClick={() => search(g + ' hits')}>{g}</button>)}</div>
    {error ? <ErrorMessage message={error} retry={() => retrySearch(query)} /> : !query ? <div className="empty-state"><h2>What are you in the mood for?</h2><p>Search for a song or pick a genre above.</p></div> : <TrackList tracks={results} loading={loading} emptyMessage="No matches found" />}
  </div>
}
