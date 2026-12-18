import { test, expect } from '@playwright/test'

const tracks = [
  { id: 'lyrics-a', title: 'Demo Sunrise', artist: 'Demo Artist', album: 'Demo Album', art: '', preview: 'https://example.test/first.wav', duration: 60, source: 'custom' },
  { id: 'lyrics-b', title: 'Demo Evening', artist: 'Demo Artist', album: 'Demo Album', art: '', preview: 'https://example.test/second.wav', duration: 60, source: 'custom' },
]
const songLyrics = (index: number) => ({ id: index + 1, title: tracks[index].title, artist: 'Demo Artist', album: 'Demo Album', duration: 60,
  source: 'LRCLIB', instrumental: false, plainLyrics: index === 0 ? 'First original demo line\nSecond original demo line' : 'Evening original demo words',
  syncedLyrics: index === 0 ? '[00:00.00]First original demo line\n[00:20.00]Second original demo line\n[00:45.00]Last original demo line' : null })
function silentWave() {
  const dataLength = 8000 * 60 * 2, data = Buffer.alloc(44 + dataLength)
  data.write('RIFF', 0); data.writeUInt32LE(36 + dataLength, 4); data.write('WAVEfmt ', 8)
  data.writeUInt32LE(16, 16); data.writeUInt16LE(1, 20); data.writeUInt16LE(1, 22)
  data.writeUInt32LE(8000, 24); data.writeUInt32LE(16000, 28); data.writeUInt16LE(2, 32); data.writeUInt16LE(16, 34)
  data.write('data', 36); data.writeUInt32LE(dataLength, 40)
  return data
}
test.beforeEach(async ({ page }) => {
  await page.route('**/api/auth/me', route => route.fulfill({ status: 401, json: { error: 'Sign in' } }))
  await page.route('**/api/search?**', route => route.fulfill({ json: { tracks } }))
  await page.route('https://example.test/*.wav', route => {
    const body = silentWave(), range = route.request().headers().range?.match(/bytes=(\d+)-(\d*)/)
    const start = range ? Number(range[1]) : 0, end = range?.[2] ? Number(range[2]) : body.length - 1
    return route.fulfill({ status: range ? 206 : 200, contentType: 'audio/wav', body: body.subarray(start, end + 1),
      headers: { 'Accept-Ranges': 'bytes', ...(range ? { 'Content-Range': `bytes ${start}-${end}/${body.length}` } : {}) } })
  })
  await page.route('**/api/lyrics?**', route => {
    const title = new URL(route.request().url()).searchParams.get('title')
    return route.fulfill({ json: { lyrics: songLyrics(title === tracks[0].title ? 0 : 1) } })
  })
})

test('lyrics follow the playing track, sync and seek full audio, and work with page history', async ({ page }) => {
  await page.goto('/search?q=demo')
  await page.getByRole('button', { name: 'Play Demo Sunrise by Demo Artist' }).click()
  const player = page.getByRole('region', { name: 'Music player' })
  await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await player.getByRole('button', { name: 'Show lyrics', exact: true }).click()
  await expect(page).toHaveURL(/\/lyrics$/)
  await expect(page.getByRole('heading', { name: 'Demo Sunrise' })).toBeVisible()
  await expect(page.getByText('Synced lyrics', { exact: true })).toBeVisible()
  await expect(page.locator('.lyrics-lines [aria-current=true]')).toContainText('First original demo line')
  await page.getByRole('button', { name: 'Second original demo line', exact: true }).click()
  await expect(page.locator('.lyrics-lines [aria-current=true]')).toContainText('Second original demo line')
  await expect.poll(async () => Number(await player.getByRole('slider', { name: 'Playback position' }).inputValue())).toBeGreaterThanOrEqual(20)
  await player.getByRole('button', { name: 'Pause', exact: true }).click()
  await expect(player.getByRole('button', { name: 'Play', exact: true })).toBeVisible()
  await page.getByRole('button', { name: 'First original demo line', exact: true }).click()
  await expect(page.locator('.lyrics-lines [aria-current=true]')).toContainText('First original demo line')
  await player.getByRole('button', { name: 'Next track' }).click()
  await expect(page.getByRole('heading', { name: 'Demo Evening' })).toBeVisible()
  await expect(page.locator('.lyrics-plain')).toHaveText('Evening original demo words')
  await expect(page.getByText('First original demo line', { exact: true })).toHaveCount(0)
  await page.goBack()
  await expect(page.getByRole('searchbox')).toHaveValue('demo')
  await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
  await page.goForward()
  await expect(page.getByRole('heading', { name: 'Demo Evening' })).toBeVisible()
})

test('mobile previews display lyrics without inaccurate timing or hiding playback controls', async ({ page }) => {
  await page.setViewportSize({ width: 320, height: 568 })
  await page.route('**/api/search?**', route => route.fulfill({ json: { tracks: tracks.map(track => ({ ...track, source: 'itunes', duration: 200 })) } }))
  await page.route('**/api/lyrics?**', route => route.fulfill({ json: { lyrics: { ...songLyrics(0), duration: 200 } } }))
  await page.goto('/search?q=demo')
  await page.getByRole('button', { name: 'Play Demo Sunrise by Demo Artist' }).click()
  const player = page.getByRole('region', { name: 'Music player' })
  await player.getByRole('button', { name: 'Show lyrics', exact: true }).click()
  await expect(page.locator('.lyrics-plain')).toContainText('First original demo line')
  await expect(page.getByText(/Preview timing is unavailable/)).toBeVisible()
  await expect(page.locator('.lyrics-lines')).toHaveCount(0)
  for (const name of ['Pause', 'Show lyrics', 'Next track', 'Open queue', 'More controls']) await expect(player.getByRole('button', { name, exact: true })).toBeInViewport()
  expect(await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)).toBe(false)
  expect(await page.locator('.lyrics-scroll').evaluate(element => element.clientHeight)).toBeGreaterThan(100)
  await expect(page.getByRole('link', { name: 'LRCLIB' })).toBeVisible()
})

test('lyrics show provider errors with retry, unavailable tracks, and instrumentals distinctly', async ({ page }) => {
  let failed = true
  await page.route('**/api/lyrics?**', route => {
    const first = new URL(route.request().url()).searchParams.get('title') === tracks[0].title
    if (first && failed) return route.fulfill({ status: 502, json: { error: 'Lyrics provider unavailable' } })
    return route.fulfill({ json: { lyrics: first ? null : { ...songLyrics(1), instrumental: true, plainLyrics: null, syncedLyrics: null } } })
  })
  await page.goto('/lyrics')
  await expect(page.getByRole('heading', { name: 'Your song, every word' })).toBeVisible()
  await page.getByRole('button', { name: 'Find a song' }).click()
  await page.getByRole('searchbox').fill('demo')
  await page.getByRole('button', { name: 'Play Demo Sunrise by Demo Artist' }).click()
  const player = page.getByRole('region', { name: 'Music player' })
  await player.getByRole('button', { name: 'Show lyrics', exact: true }).click()
  await expect(page.getByRole('alert')).toContainText('Lyrics provider unavailable')
  failed = false
  await page.getByRole('button', { name: 'Retry lyrics' }).click()
  await expect(page.getByRole('heading', { name: 'No lyrics found for this recording' })).toBeVisible()
  await player.getByRole('button', { name: 'Next track' }).click()
  await expect(page.getByRole('heading', { name: 'Instrumental', exact: true })).toBeVisible()
  await expect(player.getByRole('button', { name: 'Pause', exact: true })).toBeVisible()
})
