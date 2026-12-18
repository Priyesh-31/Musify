import Modal from './Modal'
import { usePlayerStore, useAppStore } from '@/store'
export default function QueueDrawer() {
  const { queue, queueIndex, playItem, removeFromQueue, moveQueue } = usePlayerStore()
  return <Modal title={'Play queue · ' + queue.length} wide onClose={() => useAppStore.setState({ queueOpen: false })}>
    {!queue.length && <p className="empty-state">Your queue is empty. Add tracks from search or your library.</p>}
    <ol className="queue-list">
      {queue.map((track, i) => <li key={String(track.id) + ':' + i} draggable onDragStart={e => e.dataTransfer.setData('text/plain', String(i))} onDragOver={e => e.preventDefault()} onDrop={e => { e.preventDefault(); const from = Number(e.dataTransfer.getData('text/plain')); if (Number.isInteger(from)) moveQueue(from, i) }} className={i === queueIndex ? 'current' : ''}>
        <button className="queue-track" onClick={() => playItem(track, undefined, i)}><span>{i === queueIndex ? '▶' : i + 1}</span><span><strong>{track.title}</strong><small>{track.artist}</small></span></button>
        <button className="icon-button" disabled={i === 0} aria-label={'Move ' + track.title + ' up'} onClick={() => moveQueue(i, i - 1)}>↑</button>
        <button className="icon-button" disabled={i === queue.length - 1} aria-label={'Move ' + track.title + ' down'} onClick={() => moveQueue(i, i + 1)}>↓</button>
        <button className="icon-button" aria-label={'Remove ' + track.title + ' from queue'} onClick={() => removeFromQueue(i)}>✕</button>
      </li>)}
    </ol>
  </Modal>
}
