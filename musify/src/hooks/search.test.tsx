import { act, renderHook, cleanup } from '@testing-library/react'
import { afterEach, beforeEach, expect, it, vi } from 'vitest'
import { useSearch } from './index'
import { searchItunes } from '@/services/itunes'
import type { Track } from '@/types'
vi.mock('@/services/itunes', () => ({ searchItunes: vi.fn() }))
beforeEach(() => { vi.useFakeTimers(); vi.mocked(searchItunes).mockReset() })
afterEach(() => { cleanup(); vi.useRealTimers() })
const track = (id: string): Track => ({ id, title: id, artist: 'Artist', album: '', art: '', preview: '', duration: 30 })
it('never lets a slow older request overwrite a newer query, even if the provider ignores abort', async () => {
  let oldResolve!: (tracks: Track[]) => void
  vi.mocked(searchItunes).mockImplementationOnce(() => new Promise(resolve => { oldResolve = resolve })).mockResolvedValueOnce([track('new')])
  const { result } = renderHook(() => useSearch(10))
  act(() => result.current.search('old'))
  await act(async () => { await vi.advanceTimersByTimeAsync(10) })
  act(() => result.current.search('new'))
  await act(async () => { await vi.advanceTimersByTimeAsync(10) })
  await act(async () => oldResolve([track('old')]))
  expect(result.current.results.map(t => t.id)).toEqual(['new'])
  expect(vi.mocked(searchItunes).mock.calls[0][2]?.aborted).toBe(true)
})
it('shows provider errors and clears them when retrying', async () => {
  vi.mocked(searchItunes).mockRejectedValueOnce(new Error('Provider unavailable')).mockResolvedValueOnce([])
  const { result } = renderHook(() => useSearch(10))
  act(() => result.current.search('music'))
  await act(async () => { await vi.advanceTimersByTimeAsync(10) })
  expect(result.current.error).toBe('Provider unavailable')
  act(() => result.current.search('music'))
  await act(async () => { await vi.advanceTimersByTimeAsync(10) })
  expect(result.current.error).toBeNull()
  expect(result.current.results).toEqual([])
})
it('clearing a query invalidates any in-flight result', async () => {
  let resolve!: (tracks: Track[]) => void
  vi.mocked(searchItunes).mockImplementation(() => new Promise(r => { resolve = r }))
  const { result } = renderHook(() => useSearch(10))
  act(() => result.current.search('music'))
  await act(async () => { await vi.advanceTimersByTimeAsync(10) })
  act(() => result.current.search(''))
  await act(async () => resolve([track('stale')]))
  expect(result.current.results).toEqual([])
  expect(result.current.loading).toBe(false)
})
