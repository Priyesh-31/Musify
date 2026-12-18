import { expect, it } from 'vitest'
import { activeLyricLine, canSyncLyrics, parseLrc, type Lyrics } from './lyrics'
import type { Track } from '@/types'

it('parses fractional and repeated timestamps, sorts lines and preserves text brackets', () => {
  expect(parseLrc('[ar:Demo Artist]\n[00:03.12]Third [echo]\n[00:01.5][00:02.050]Repeat\n[00:04.00]\n[00:77]invalid')).toEqual([
    { time: 1.5, text: 'Repeat' }, { time: 2.05, text: 'Repeat' }, { time: 3.12, text: 'Third [echo]' }, { time: 4, text: '' },
  ])
  expect(parseLrc('[00:01.00]<00:01.00>Original <00:01.50>words')[0].text).toBe('Original words')
  expect(parseLrc('[ar:Artist]\nUntimed text')).toEqual([])
})
it('highlights correctly before the first line and after forward/backward seeks', () => {
  const lines = parseLrc('[00:02]First\n[00:05]Second\n[00:10]Third')
  expect(activeLyricLine(lines, 0)).toBe(-1)
  expect(activeLyricLine(lines, 10)).toBe(2)
  expect(activeLyricLine(lines, 2)).toBe(0)
  expect(activeLyricLine(lines, 9)).toBe(1)
  expect(activeLyricLine([], 9)).toBe(-1)
})
it('syncs only matching full recordings, never iTunes previews or unknown offsets', () => {
  const track: Track = { id: 'test', title: 'Original', artist: 'Demo', album: '', art: '', preview: '', duration: 200, source: 'custom' }
  const lyrics: Lyrics = { id: 1, title: 'Original', artist: 'Demo', album: '', duration: 200, instrumental: false, plainLyrics: 'Original words', syncedLyrics: '[00:02]Original words', source: 'LRCLIB' }
  expect(canSyncLyrics(track, 200, lyrics)).toBe(true)
  expect(canSyncLyrics(track, 30, lyrics)).toBe(false)
  expect(canSyncLyrics(track, 0, lyrics)).toBe(false)
  expect(canSyncLyrics({ ...track, source: 'itunes' }, 200, lyrics)).toBe(false)
  expect(canSyncLyrics(track, 200, { ...lyrics, duration: 210 })).toBe(false)
  expect(canSyncLyrics(track, 200, { ...lyrics, syncedLyrics: '[offset:+200]\n[00:02]Original words' })).toBe(false)
})
