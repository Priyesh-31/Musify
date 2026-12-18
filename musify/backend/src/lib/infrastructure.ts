import { createClient } from 'redis'
import { rateLimit } from 'express-rate-limit'
import { RedisStore } from 'rate-limit-redis'
import { config } from '../config.js'

export const redis = config.redisUrl ? createClient({ url: config.redisUrl, disableOfflineQueue: true,
  socket: { connectTimeout: 5000, reconnectStrategy: retries => retries >= 5 ? new Error('Redis unavailable') : Math.min(250 * 2 ** retries, 5000) },
}) : null
redis?.on('error', () => console.error(JSON.stringify({ event: 'redis_error' })))
export function limiter(prefix: string, limit: number, windowMs = 60000) {
  return rateLimit({
    windowMs, limit, standardHeaders: 'draft-7', legacyHeaders: false,
    message: { error: 'Too many requests. Please try again shortly.' },
    ...(redis ? { store: new RedisStore({ prefix: 'musify:rate:' + prefix + ':', sendCommand: (...args: string[]) => redis.sendCommand(args) }) } : {}),
  })
}
const cache = new Map<string, { expires: number; value: string }>()
export async function cached<T>(key: string, load: () => Promise<T>): Promise<T> {
  const fullKey = 'musify:cache:' + key
  const hit = redis ? await redis.get(fullKey) : cache.get(fullKey)
  if (typeof hit === 'string') return JSON.parse(hit) as T
  if (hit && hit.expires > Date.now()) return JSON.parse(hit.value) as T
  const value = await load()
  const serialized = JSON.stringify(value)
  if (redis) await redis.set(fullKey, serialized, { EX: 300 })
  else {
    if (cache.size >= 300) cache.delete(cache.keys().next().value!)
    cache.set(fullKey, { expires: Date.now() + 300000, value: serialized })
  }
  return value
}

