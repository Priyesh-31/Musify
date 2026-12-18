import 'dotenv/config'
import { PrismaClient } from '@prisma/client'
import { spawnSync } from 'node:child_process'
import { createRequire } from 'node:module'
const require = createRequire(import.meta.url)
const cli = require.resolve('prisma')
const url = new URL(process.env.DATABASE_URL)
if (!url.searchParams.has('connect_timeout')) url.searchParams.set('connect_timeout', '20')
process.env.DATABASE_URL = url.toString()
const prisma = new PrismaClient()
const baseline = {
  User: ['id', 'deviceId', 'createdAt', 'updatedAt'],
  TrackCache: ['id', 'title', 'artist', 'album', 'art', 'preview', 'duration', 'genre', 'source', 'createdAt', 'updatedAt'],
  UserLike: ['userId', 'trackId', 'createdAt'],
  UserRecent: ['id', 'userId', 'trackId', 'playedAt'],
  Playlist: ['id', 'userId', 'name', 'description', 'createdAt', 'updatedAt'],
  PlaylistTrack: ['playlistId', 'trackId', 'position', 'addedAt'],
}
function run(args) {
  const result = spawnSync(process.execPath, [cli, ...args], { stdio: 'inherit', env: process.env })
  if (result.status !== 0) throw new Error('Migration command failed')
}
try {
  const rows = await prisma.$queryRaw`SELECT table_name, column_name FROM information_schema.columns WHERE table_schema = 'public'`
  const tables = new Map()
  for (const row of rows) tables.set(row.table_name, [...(tables.get(row.table_name) || []), row.column_name])
  let applied = []
  if (tables.has('_prisma_migrations')) applied = await prisma.$queryRaw`SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`
  const needsBaseline = tables.has('User') && !applied.length
  const matches = Object.entries(baseline).every(([name, columns]) => {
    const actual = tables.get(name) || []
    return actual.length === columns.length && columns.every(column => actual.includes(column))
  })
  if (process.argv.includes('--inspect')) {
    console.log(JSON.stringify({ existingTables: [...tables.keys()].filter(t => t in baseline || t === 'Session' || t === '_prisma_migrations'), appliedMigrations: applied, needsBaseline, matchesOriginalSchema: matches }, null, 2))
  } else {
    if (needsBaseline) {
      if (!process.argv.includes('--baseline-existing') || !matches) throw new Error('Existing database needs a verified baseline. Run with --inspect; only the unchanged original schema can use --baseline-existing.')
      run(['migrate', 'resolve', '--applied', '202612010001_baseline'])
    }
    run(['migrate', 'deploy'])
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : 'Migration failed')
  process.exitCode = 1
} finally { await prisma.$disconnect() }
