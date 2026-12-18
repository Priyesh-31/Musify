import { create } from 'zustand'
import type { Track } from '@/types'
import { readLocal, writeLocal } from '@/services/storage'
import { playbackUrl } from '@/services/playback'
import { useAppStore } from './index'

export const audioEl = new Audio()
audioEl.preload = 'metadata'
type RepeatMode = 'off' | 'all' | 'one'
interface PlayerStore {
  currentTrack: Track | null; queue: Track[]; queueIndex: number; isPlaying: boolean
  isShuffle: boolean; repeatMode: RepeatMode; isRepeat: boolean; isMuted: boolean; volume: number
  progress: number; duration: number; loading: boolean; error: string | null
  shuffleBag: number[]; history: number[]; sleepUntil: number | null
  setQueue: (tracks: Track[], index?: number) => void
  playItem: (track: Track, queue?: Track[], index?: number) => void
  togglePlay: () => void; nextTrack: (ended?: boolean) => void; prevTrack: () => void
  seekTo: (seconds: number) => void; setVolume: (volume: number) => void
  toggleMute: () => void; toggleShuffle: () => void; toggleRepeat: () => void
  setProgress: (seconds: number) => void; setDuration: (seconds: number) => void; setIsPlaying: (value: boolean) => void
  addToQueue: (track: Track) => void; removeFromQueue: (index: number) => void; moveQueue: (from: number, to: number) => void
  setSleep: (minutes: number) => void
}
const defaults = { queue: [] as Track[], queueIndex: -1, currentTrack: null as Track | null, volume: .75, isShuffle: false, repeatMode: 'off' as RepeatMode, isMuted: false }
const saved = { ...defaults, ...readLocal<Partial<typeof defaults>>('musify-player', {}) }
const bagFor = (queue: Track[], index: number) => queue.map((_, i) => i).filter(i => i !== index).sort(() => Math.random() - .5)
let playVersion = 0
let sleepTimer: ReturnType<typeof setTimeout> | undefined
function playbackError() {
  return audioEl.src.includes('/api/audio/preview?')
    ? 'Preview could not load. Check that the Musify API is running, then retry or choose another track.'
    : 'This audio is unavailable. Retry or choose another track.'
}
async function startAudio() {
  const version = ++playVersion
  usePlayerStore.setState({ loading: true, error: null })
  try { await audioEl.play() }
  catch (error) {
    if (version !== playVersion) return
    const blocked = !!error && typeof error === 'object' && 'name' in error && error.name === 'NotAllowedError'
    usePlayerStore.setState({ isPlaying: false, loading: false, error: blocked ? 'Playback is paused by your browser. Press Play to continue.' : playbackError() })
  }
}
export const usePlayerStore = create<PlayerStore>((set, get) => ({
  ...saved, isRepeat: saved.repeatMode !== 'off', isPlaying: false, progress: 0, duration: 0, loading: false, error: null,
  shuffleBag: bagFor(saved.queue, saved.queueIndex), history: [], sleepUntil: null,
  setQueue: (tracks, index = 0) => set({ queue: tracks, queueIndex: Math.min(index, tracks.length - 1), shuffleBag: bagFor(tracks, index) }),
  playItem: (track, newQueue, startIndex) => {
    if (!track.preview) { set({ error: 'No preview available for this track', loading: false }); return }
    const previous = get()
    let queue = newQueue || previous.queue
    let index = startIndex ?? queue.findIndex(t => String(t.id) === String(track.id))
    if (index < 0) { queue = [...queue, track]; index = queue.length - 1 }
    playVersion++; audioEl.pause()
    set({ currentTrack: track, queue, queueIndex: index, progress: 0, duration: 0, error: null,
      history: newQueue ? [] : [...previous.history, previous.queueIndex].filter(i => i >= 0).slice(-200),
      ...(newQueue ? { shuffleBag: bagFor(queue, index) } : {}) })
    audioEl.src = playbackUrl(track, audioEl)
    audioEl.volume = get().isMuted ? 0 : get().volume
    void startAudio()
  },
  togglePlay: () => {
    const { currentTrack } = get()
    if (!currentTrack) { useAppStore.getState().showToast('Pick a track first'); return }
    if (audioEl.paused) {
      if (!audioEl.getAttribute('src') || audioEl.error) audioEl.src = playbackUrl(currentTrack, audioEl)
      audioEl.volume = get().isMuted ? 0 : get().volume
      void startAudio()
    } else { playVersion++; audioEl.pause() }
  },
  nextTrack: (ended = false) => {
    const { queue, queueIndex, isShuffle, repeatMode } = get()
    if (!queue.length) return
    if (ended && repeatMode === 'one') { audioEl.currentTime = 0; void startAudio(); return }
    let next = queueIndex + 1
    if (isShuffle) {
      let bag = get().shuffleBag
      if (!bag.length && repeatMode === 'all') bag = bagFor(queue, queueIndex)
      next = bag[0] ?? (repeatMode === 'all' ? queueIndex : queue.length)
      set({ shuffleBag: bag.slice(1) })
    }
    if (next >= queue.length) {
      if (repeatMode === 'all') next = 0
      else { audioEl.pause(); set({ isPlaying: false, loading: false }); return }
    }
    get().playItem(queue[next], undefined, next)
  },
  prevTrack: () => {
    if (audioEl.currentTime > 3) { get().seekTo(0); return }
    const { queue, queueIndex, history } = get()
    const previous = history[history.length - 1] ?? Math.max(0, queueIndex - 1)
    if (queue[previous]) { get().playItem(queue[previous], undefined, previous); set({ history: history.slice(0, -1) }) }
  },
  seekTo: seconds => {
    const value = Math.max(0, Math.min(Number.isFinite(seconds) ? seconds : 0, get().duration || 0))
    if (audioEl.readyState) audioEl.currentTime = value
    set({ progress: value })
  },
  setVolume: v => {
    const volume = Math.max(0, Math.min(1, Number.isFinite(v) ? v : .75))
    audioEl.volume = volume; set({ volume, isMuted: volume === 0 })
  },
  toggleMute: () => { const isMuted = !get().isMuted; audioEl.volume = isMuted ? 0 : get().volume; set({ isMuted }) },
  toggleShuffle: () => set({ isShuffle: !get().isShuffle, shuffleBag: bagFor(get().queue, get().queueIndex) }),
  toggleRepeat: () => { const repeatMode = ({ off: 'all', all: 'one', one: 'off' } as const)[get().repeatMode]; set({ repeatMode, isRepeat: repeatMode !== 'off' }) },
  setProgress: progress => set({ progress }),
  setDuration: duration => set({ duration: Number.isFinite(duration) ? duration : 0 }),
  setIsPlaying: isPlaying => set({ isPlaying }),
  addToQueue: track => {
    if (get().queue.length >= 500) { useAppStore.getState().showToast('Queue is full (500 tracks)'); return }
    const queue = [...get().queue, track]
    set({ queue, shuffleBag: bagFor(queue, get().queueIndex) })
    useAppStore.getState().showToast('Added to queue')
  },
  removeFromQueue: index => {
    const s = get(), queue = s.queue.filter((_, i) => i !== index)
    const queueIndex = index < s.queueIndex ? s.queueIndex - 1 : Math.min(s.queueIndex, queue.length - 1)
    set({ queue, queueIndex, shuffleBag: bagFor(queue, queueIndex), history: [] })
    if (index === s.queueIndex) {
      if (queue.length) get().playItem(queue[queueIndex], undefined, queueIndex)
      else { audioEl.pause(); audioEl.removeAttribute('src'); set({ currentTrack: null, progress: 0, duration: 0, isPlaying: false }) }
    }
  },
  moveQueue: (from, to) => {
    const s = get()
    if (from === to || to < 0 || from < 0 || to >= s.queue.length || from >= s.queue.length) return
    const indexed = s.queue.map((track, i) => ({ track, i }))
    const [entry] = indexed.splice(from, 1); indexed.splice(to, 0, entry)
    const queue = indexed.map(x => x.track), queueIndex = indexed.findIndex(x => x.i === s.queueIndex)
    set({ queue, queueIndex, history: [], shuffleBag: bagFor(queue, queueIndex) })
  },
  setSleep: minutes => {
    clearTimeout(sleepTimer)
    set({ sleepUntil: minutes ? Date.now() + minutes * 60000 : null })
    if (minutes) sleepTimer = setTimeout(() => { audioEl.pause(); set({ sleepUntil: null }); useAppStore.getState().showToast('Sleep timer finished') }, minutes * 60000)
  },
}))
let lastLoggedSrc = ''
audioEl.addEventListener('timeupdate', () => usePlayerStore.getState().setProgress(audioEl.currentTime))
audioEl.addEventListener('loadedmetadata', () => usePlayerStore.getState().setDuration(audioEl.duration))
audioEl.addEventListener('playing', () => {
  usePlayerStore.setState({ isPlaying: true, loading: false, error: null })
  const track = usePlayerStore.getState().currentTrack
  if (track && lastLoggedSrc !== audioEl.src) { useAppStore.getState().addToRecent(track); lastLoggedSrc = audioEl.src }
})
audioEl.addEventListener('loadstart', () => { lastLoggedSrc = ''; usePlayerStore.setState({ loading: true }) })
audioEl.addEventListener('pause', () => usePlayerStore.setState({ isPlaying: false, loading: false }))
audioEl.addEventListener('waiting', () => usePlayerStore.setState({ loading: true }))
audioEl.addEventListener('error', () => usePlayerStore.setState({ error: playbackError(), loading: false, isPlaying: false }))
audioEl.addEventListener('ended', () => { lastLoggedSrc = ''; usePlayerStore.getState().nextTrack(true) })
usePlayerStore.subscribe((s, prev) => {
  if (s.queue === prev.queue && s.queueIndex === prev.queueIndex && s.volume === prev.volume && s.isMuted === prev.isMuted && s.isShuffle === prev.isShuffle && s.repeatMode === prev.repeatMode && s.currentTrack === prev.currentTrack) return
  try { writeLocal('musify-player', { queue: s.queue, queueIndex: s.queueIndex, currentTrack: s.currentTrack, volume: s.volume, isMuted: s.isMuted, isShuffle: s.isShuffle, repeatMode: s.repeatMode }) }
  catch { useAppStore.getState().showToast('Player preferences could not be saved on this device') }
})
