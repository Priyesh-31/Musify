import { useAppStore } from '@/store'
import { useCatalog } from '@/hooks'
import { CHART_GENRES } from '@/data/static'
import TrackList from '@/components/TrackList'
import { ErrorMessage } from './HomeView'
export default function ChartsView() {
  const index = useAppStore(s => s.chartIndex)
  const setIndex = (chartIndex: number) => useAppStore.setState({ chartIndex })
  const { tracks, loading, error, retry } = useCatalog(CHART_GENRES[index].query, 30)
  return <div className="page"><h1>A world of music</h1><p className="text-tx3 mb-6">Explore international and regional music from the iTunes catalogue.</p><div className="action-row mb-5">{CHART_GENRES.map((g, i) => <button className={'chip ' + (index === i ? 'active' : '')} key={g.label} onClick={() => setIndex(i)}>{g.label}</button>)}</div>{error ? <ErrorMessage message={error} retry={retry} /> : <TrackList tracks={tracks} loading={loading} />}</div>
}
