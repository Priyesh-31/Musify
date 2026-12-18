import type { RequestHandler, Request, Response } from 'express'
import { z } from 'zod'

export class HttpError extends Error {
  constructor(public status: number, message: string) { super(message) }
}
export const asyncRoute = (fn: (req: Request, res: Response) => Promise<unknown>): RequestHandler =>
  (req, res, next) => { Promise.resolve(fn(req, res)).catch(next) }

export const pagination = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(50),
  offset: z.coerce.number().int().min(0).max(100000).default(0),
})
const mediaUrl = z.string().max(2048).refine(v => !v || /^https:\/\//i.test(v) || /^\/(?!\/)/.test(v), 'Use an HTTPS URL or local path')
export const trackSchema = z.object({
  id: z.union([z.string().min(1).max(160), z.number().int().positive()]).transform(String),
  title: z.string().trim().min(1).max(300), artist: z.string().trim().min(1).max(300),
  album: z.string().max(300).default(''), art: mediaUrl.default(''), preview: mediaUrl.default(''),
  duration: z.number().int().min(0).max(86400), genre: z.string().max(120).optional(),
  source: z.enum(['itunes', 'local', 'jamendo', 'custom']).default('custom'),
})
export const playlistSchema = z.object({
  name: z.string().trim().min(1).max(80), description: z.string().trim().max(500).default(''),
  cover: mediaUrl.default(''),
})
