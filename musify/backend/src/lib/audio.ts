import { spawn } from 'node:child_process'
import { createRequire } from 'node:module'
import { HttpError } from './http.js'

const binary: unknown = createRequire(import.meta.url)('ffmpeg-static')
const ffmpegPath = typeof binary === 'string' ? binary : null

const MAX_INPUT = 8 * 1024 * 1024
const MAX_OUTPUT = 2 * 1024 * 1024
const MAX_CACHE = 24 * 1024 * 1024
const cache = new Map<string, { data: Buffer; expires: number }>()
const pending = new Map<string, Promise<Buffer>>()
let cacheBytes = 0

export function validatePreviewUrl(input: string): string {
  let url: URL
  try { url = new URL(input) } catch { throw new HttpError(400, 'Invalid preview URL') }
  // No user-supplied origins, redirects, ports or arbitrary network protocols.
  if (url.protocol !== 'https:' || url.hostname !== 'audio-ssl.itunes.apple.com' || url.port || url.username || url.password ||
      !/^\/itunes-assets\/AudioPreview[^/]*\/.+\.m4a$/.test(url.pathname)) throw new HttpError(400, 'Only Apple preview audio is supported')
  return url.href
}

async function download(url: string): Promise<Buffer> {
  const controller = new AbortController()
  const timeout = setTimeout(() => controller.abort(), 10000)
  try {
    const response = await fetch(url, { signal: controller.signal, redirect: 'error' })
    if (!response.ok || !response.body) throw new Error('Preview unavailable')
    if (Number(response.headers.get('content-length')) > MAX_INPUT) throw new Error('Preview too large')
    const chunks: Buffer[] = []
    let bytes = 0
    for await (const chunk of response.body) {
      bytes += chunk.length
      if (bytes > MAX_INPUT) { controller.abort(); throw new Error('Preview too large') }
      chunks.push(Buffer.from(chunk))
    }
    return Buffer.concat(chunks)
  } catch { throw new HttpError(502, 'The music provider could not deliver this preview. Try another track.') }
  finally { clearTimeout(timeout) }
}

export function transcodePreview(input: Buffer): Promise<Buffer> {
  if (!ffmpegPath) throw new HttpError(503, 'Audio conversion is unavailable on this server')
  return new Promise((resolve, reject) => {
    // Only bytes go to FFmpeg, never a remote URL. Disable all network protocols.
    const child = spawn(ffmpegPath, ['-hide_banner', '-loglevel', 'error', '-protocol_whitelist', 'pipe', '-i', 'pipe:0',
      '-map', '0:a:0', '-vn', '-t', '90', '-threads', '1', '-ac', '2', '-ar', '44100', '-codec:a', 'libmp3lame', '-b:a', '128k', '-f', 'mp3', 'pipe:1'],
    { windowsHide: true, stdio: ['pipe', 'pipe', 'ignore'] })
    const chunks: Buffer[] = []
    let bytes = 0, finished = false
    const finish = (error?: HttpError) => {
      if (finished) return
      finished = true; clearTimeout(timeout)
      if (error) { child.kill(); reject(error) }
      else resolve(Buffer.concat(chunks))
    }
    const timeout = setTimeout(() => finish(new HttpError(504, 'Preview conversion timed out')), 10000)
    child.on('error', () => finish(new HttpError(503, 'Audio conversion could not start')))
    child.stdout.on('data', (chunk: Buffer) => {
      bytes += chunk.length
      if (bytes > MAX_OUTPUT) finish(new HttpError(502, 'Invalid preview audio'))
      else chunks.push(chunk)
    })
    child.stdin.on('error', () => finish(new HttpError(502, 'Preview audio could not be decoded')))
    child.on('close', code => finish(code || !bytes ? new HttpError(502, 'Preview audio could not be decoded') : undefined))
    child.stdin.end(input)
  })
}

export async function getMp3Preview(input: string): Promise<Buffer> {
  const url = validatePreviewUrl(input)
  for (const [key, value] of cache) if (value.expires <= Date.now()) { cache.delete(key); cacheBytes -= value.data.length }
  const hit = cache.get(url)
  if (hit) return hit.data
  const existing = pending.get(url)
  if (existing) return existing
  if (pending.size >= 2) throw new HttpError(503, 'Audio service is busy. Please retry shortly.')
  const task = download(url).then(transcodePreview).then(data => {
    while (cacheBytes + data.length > MAX_CACHE && cache.size) {
      const key = cache.keys().next().value!
      cacheBytes -= cache.get(key)!.data.length; cache.delete(key)
    }
    cache.set(url, { data, expires: Date.now() + 60000 }); cacheBytes += data.length
    return data
  }).finally(() => pending.delete(url))
  pending.set(url, task)
  return task
}
