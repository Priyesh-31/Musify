import { describe, expect, it } from 'vitest'
import { clamp, fmtTime, truncate } from './index'

describe('fmtTime', () => {
  it('formats seconds as minutes and zero-padded seconds', () => {
    expect(fmtTime(0)).toBe('0:00')
    expect(fmtTime(65)).toBe('1:05')
  })

  it('handles missing or negative values safely', () => {
    expect(fmtTime(undefined as unknown as number)).toBe('0:00')
    expect(fmtTime(-1)).toBe('0:00')
  })
})

describe('truncate', () => {
  it('shortens strings over the requested length', () => {
    expect(truncate('abcdef', 3)).toBe('abc…')
    expect(truncate('abc', 3)).toBe('abc')
  })
})

describe('clamp', () => {
  it('limits values to the inclusive range', () => {
    expect(clamp(-1, 0, 1)).toBe(0)
    expect(clamp(2, 0, 1)).toBe(1)
    expect(clamp(0.5, 0, 1)).toBe(0.5)
  })
})
