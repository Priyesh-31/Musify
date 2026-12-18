import { PrismaClient } from '@prisma/client'
import { config } from './config.js'

const url = new URL(config.databaseUrl)
if (!url.searchParams.has('connection_limit')) url.searchParams.set('connection_limit', process.env.DB_POOL_SIZE || '5')
if (!url.searchParams.has('connect_timeout')) url.searchParams.set('connect_timeout', '15')
if (!url.searchParams.has('pool_timeout')) url.searchParams.set('pool_timeout', '15')
export const prisma = new PrismaClient({ datasources: { db: { url: url.toString() } } })
