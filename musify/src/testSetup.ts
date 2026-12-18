import { vi } from 'vitest'
import '@testing-library/jest-dom/vitest'
class TestAudio extends EventTarget {
  src = ''; preload = ''; volume = .75; currentTime = 0; duration = 30; paused = true; readyState = 1
  play = vi.fn(async () => { this.paused = false })
  pause = vi.fn(() => { this.paused = true })
  canPlayType = vi.fn(() => 'probably')
  getAttribute(name: string) { return name === 'src' ? this.src : null }
  removeAttribute(name: string) { if (name === 'src') this.src = '' }
}
vi.stubGlobal('Audio', TestAudio)
