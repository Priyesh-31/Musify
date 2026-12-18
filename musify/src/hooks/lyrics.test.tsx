import { act, cleanup, renderHook } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useLyrics } from './lyrics'
import { fetchLyrics, type Lyrics } from '@/services/lyrics'
import type { Track } from '@/types'

vi.mock('@/services/lyrics', async original => ({ ...await original<typeof import('@/services/lyrics')>(), fetchLyrics: vi.fn() }))
const track = (id: string): Track => ({ id, title: id, artist: 'Demo', album: '', art: '', preview: '', duration: 200 })
const lyrics = (title: string): Lyrics => ({ id: 1, title, artist: 'Demo', album: '', duration: 200, instrumental: false, plainLyrics: 'Original demo words', syncedLyrics: null, source: 'LRCLIB' })
beforeEach(() => vi.mocked(fetchLyrics).mockReset())
afterEach(cleanup)

it('aborts the previous song and ignores late lyrics after switching tracks', async () => {
  let oldResolve!: (value: Lyrics) => void
  vi.mocked(fetchLyrics).mockImplementationOnce(() => new Promise(resolve => { oldResolve = resolve })).mockResolvedValueOnce(lyrics('new'))
  const { result, rerender } = renderHook(({ song }) => useLyrics(song), { initialProps: { song: track('old') } })
  expect(result.current.loading).toBe(true)
  await act(async () => rerender({ song: track('new') }))
  expect(result.current.lyrics?.title).toBe('new')
  expect(vi.mocked(fetchLyrics).mock.calls[0][1].aborted).toBe(true)
  await act(async () => oldResolve(lyrics('old')))
  expect(result.current.lyrics?.title).toBe('new')
})
it('clears the previous lyrics while the next song loads, including an emptied player', async () => {
  vi.mocked(fetchLyrics).mockResolvedValueOnce(lyrics('first')).mockImplementationOnce(() => new Promise(() => {}))
  const { result, rerender } = renderHook(({ song }: { song: Track | null }) => useLyrics(song), { initialProps: { song: track('first') as Track | null } })
  await act(async () => {})
  expect(result.current.lyrics?.title).toBe('first')
  act(() => rerender({ song: track('second') }))
  expect(result.current.lyrics).toBeNull()
  expect(result.current.loading).toBe(true)
  act(() => rerender({ song: null }))
  expect(result.current.lyrics).toBeNull()
  expect(result.current.loading).toBe(false)
})
it('distinguishes failed requests from missing lyrics and supports retry', async () => {
  vi.mocked(fetchLyrics).mockRejectedValueOnce(new Error('Provider unavailable')).mockResolvedValueOnce(null)
  const { result } = renderHook(() => useLyrics(track('retry')))
  await act(async () => {})
  expect(result.current.error).toBe('Provider unavailable')
  await act(async () => result.current.retry())
  expect(result.current.error).toBeNull()
  expect(result.current.lyrics).toBeNull()
  expect(result.current.loading).toBe(false)
})
