import { usePlayerStore, useAppStore } from '@/store'
import { fmtTime } from '@/utils'
import type { Track } from '@/types'
export default function TrackRow({ track, index, queue }: { track: Track; index: number; queue: Track[] }) {
  const player = usePlayerStore()
  const app = useAppStore()
  const playing = String(player.currentTrack?.id) === String(track.id)
  const liked = app.isLiked(track.id)
  return <div className={'track-row ' + (playing ? 'playing' : '')}>
    <span className="track-number">{playing && player.isPlaying ? '♫' : index + 1}</span>
    <div className="track-art">{track.art ? <img src={track.art} alt="" loading="lazy" /> : '♫'}</div>
    <button className="track-title" onClick={() => player.playItem(track, queue, index)} aria-label={'Play ' + track.title + ' by ' + track.artist}><strong>{track.title}</strong><small>{track.artist}{track.explicit ? ' · Explicit' : ''}</small></button>
    <div className="track-actions">
      <button className={'icon-button ' + (liked ? 'text-pink' : '')} aria-label={(liked ? 'Unlike ' : 'Like ') + track.title} aria-pressed={liked} onClick={() => app.toggleLike(track)}>♥</button>
      <button className="icon-button" aria-label={'Add ' + track.title + ' to playlist'} onClick={() => useAppStore.setState({ modal: 'addTrack', selectedTrack: track })}>＋</button>
      <button className="icon-button queue-add" aria-label={'Add ' + track.title + ' to queue'} onClick={() => player.addToQueue(track)}>☷</button>
      <span className="track-duration">{fmtTime(track.duration)}</span>
    </div>
  </div>
}
