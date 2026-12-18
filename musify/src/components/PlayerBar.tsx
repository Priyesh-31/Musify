import { useEffect, useState } from 'react'
import { usePlayerStore, useAppStore } from '@/store'
import { fmtTime } from '@/utils'
import Modal from './Modal'

function TransportControls() {
  const p = usePlayerStore()
  return <div className="player-controls">
    <button className={'icon-button ' + (p.isShuffle ? 'text-accent' : '')} title="Shuffle" aria-label="Shuffle" aria-pressed={p.isShuffle} onClick={p.toggleShuffle}>⤨</button>
    <button className="icon-button" title="Previous track" aria-label="Previous track" disabled={!p.queue.length} onClick={p.prevTrack}>⏮</button>
    <button className="play-button" title={p.isPlaying ? 'Pause' : 'Play'} aria-label={p.isPlaying ? 'Pause' : 'Play'} disabled={!p.currentTrack} onClick={p.togglePlay}>{p.loading ? '…' : p.isPlaying ? 'Ⅱ' : '▶'}</button>
    <button className="icon-button" title="Next track" aria-label="Next track" disabled={!p.queue.length} onClick={() => p.nextTrack()}>⏭</button>
    <button className={'icon-button ' + (p.repeatMode !== 'off' ? 'text-accent' : '')} title={'Repeat: ' + p.repeatMode} aria-label={'Repeat: ' + p.repeatMode} onClick={p.toggleRepeat}>{p.repeatMode === 'one' ? '↻1' : '↻'}</button>
  </div>
}
function PlaybackProgress() {
  const p = usePlayerStore()
  return <div className="player-progress"><span>{fmtTime(p.progress)}</span><input aria-label="Playback position" type="range" min={0} max={p.duration || 1} step={.1} value={Math.min(p.progress, p.duration || 1)} onChange={e => p.seekTo(Number(e.target.value))} disabled={!p.duration} /><span>{fmtTime(p.duration)}</span></div>
}
export default function PlayerBar() {
  const p = usePlayerStore()
  const app = useAppStore()
  const [moreOpen, setMoreOpen] = useState(false)
  useEffect(() => { setMoreOpen(false) }, [app.view, app.activePlaylistId])
  const liked = !!p.currentTrack && app.isLiked(p.currentTrack.id)
  const status = p.loading ? 'Loading…' : p.isPlaying ? 'Now playing' : p.currentTrack ? 'Paused' : 'Music player'
  return <>
    <section className="player" aria-label="Music player">
      <div className="now-playing">
        <div className="player-art">{p.currentTrack?.art ? <img src={p.currentTrack.art} alt="" /> : '♫'}</div>
        <button className="player-track-details" title={p.currentTrack ? p.currentTrack.title + ' · ' + p.currentTrack.artist : 'Choose a song to start'} aria-label="Show now playing" onClick={() => setMoreOpen(true)}>
          <span className="player-status">{status}</span>
          <strong className="block truncate">{p.currentTrack?.title || 'Find your next favourite'}</strong>
          <small className="block truncate text-tx3">{p.currentTrack ? p.currentTrack.artist + (p.currentTrack.source === 'itunes' ? ' · Preview' : '') : 'Choose a song to start'}</small>
        </button>
        <button className={'icon-button ' + (liked ? 'text-pink' : '')} disabled={!p.currentTrack} title={liked ? 'Unlike' : 'Like'} aria-label={liked ? 'Unlike current track' : 'Like current track'} aria-pressed={liked} onClick={() => p.currentTrack && app.toggleLike(p.currentTrack)}>♥</button>
      </div>
      <div className="player-middle"><TransportControls /><PlaybackProgress /></div>
      <div className="player-extra">
        <button className={'icon-button lyrics-toggle ' + (app.view === 'lyrics' ? 'text-accent' : '')} title="Lyrics" aria-label="Show lyrics" aria-pressed={app.view === 'lyrics'} onClick={() => app.setView('lyrics')}><svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.7" aria-hidden="true"><path d="M5 5h14M5 10h14M5 15h9M5 20h9" /><path d="m17 16 4 2-4 2z" /></svg><span>Lyrics</span></button>
        <button className="icon-button" title={'Queue · ' + p.queue.length + ' tracks'} aria-label="Open queue" onClick={() => useAppStore.setState({ queueOpen: true })}>☷</button>
        <div className="volume-controls"><button className="icon-button" title={p.isMuted ? 'Unmute' : 'Mute'} aria-label={p.isMuted ? 'Unmute' : 'Mute'} onClick={p.toggleMute}>{p.isMuted ? '◌' : '♪'}</button><input aria-label="Volume" type="range" min={0} max={1} step={.01} value={p.isMuted ? 0 : p.volume} onChange={e => p.setVolume(Number(e.target.value))} /></div>
        <button className="icon-button" title="More controls" aria-label="More controls" aria-haspopup="dialog" aria-expanded={moreOpen} onClick={() => setMoreOpen(true)}>•••</button>
      </div>
      {p.error && <div role="alert" className="player-error">{p.error}<button className="text-button" onClick={p.togglePlay}>Retry</button><button className="text-button" onClick={() => p.nextTrack()}>Skip</button></div>}
    </section>
    {moreOpen && <Modal title="Playback controls" onClose={() => setMoreOpen(false)}>
      <div className="expanded-track">
        {p.currentTrack?.art && <img src={p.currentTrack.art} alt="" />}
        <div><p className="eyebrow">{status}</p><h3>{p.currentTrack?.title || 'Choose a song to start'}</h3><p className="text-tx3">{p.currentTrack?.artist}</p>{p.currentTrack?.source === 'itunes' && <small className="text-tx3">iTunes preview</small>}</div>
      </div>
      <TransportControls /><PlaybackProgress />
      <div className="expanded-volume">
        <label htmlFor="expanded-volume">Volume <output>{Math.round((p.isMuted ? 0 : p.volume) * 100)}%</output></label>
        <div><button className="icon-button" aria-label="Decrease volume" onClick={() => p.setVolume((p.isMuted ? 0 : p.volume) - .1)}>−</button><input id="expanded-volume" aria-label="Volume" type="range" min={0} max={1} step={.01} value={p.isMuted ? 0 : p.volume} onChange={e => p.setVolume(Number(e.target.value))} /><button className="icon-button" aria-label="Increase volume" onClick={() => p.setVolume((p.isMuted ? 0 : p.volume) + .1)}>＋</button></div>
        <button className="text-button" onClick={p.toggleMute}>{p.isMuted ? 'Unmute' : 'Mute'}</button>
      </div>
      <div className="action-row">
        <button className="secondary-button" onClick={() => { setMoreOpen(false); app.setView('lyrics') }}>Show lyrics</button>
        <button className="secondary-button" disabled={!p.currentTrack} aria-pressed={liked} onClick={() => p.currentTrack && app.toggleLike(p.currentTrack)}>{liked ? '♥ Liked' : '♡ Like song'}</button>
        <button className="secondary-button" disabled={!p.currentTrack} onClick={() => { setMoreOpen(false); useAppStore.setState({ selectedTrack: p.currentTrack, modal: 'addTrack' }) }}>Add to playlist</button>
        <button className="secondary-button" onClick={() => { setMoreOpen(false); useAppStore.setState({ queueOpen: true }) }}>View queue ({p.queue.length})</button>
      </div>
      <label className="sleep-control">Sleep timer<select defaultValue="" onChange={e => p.setSleep(Number(e.target.value))}><option value="" disabled>Choose duration</option><option value="0">Off</option>{[15, 30, 45, 60].map(minutes => <option key={minutes} value={minutes}>{minutes} minutes</option>)}</select></label>
      {p.sleepUntil && <p className="text-sm text-tx3">Playback will pause at {new Date(p.sleepUntil).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}.</p>}
    </Modal>}
  </>
}
