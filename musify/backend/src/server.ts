import { config } from './config.js'
import { prisma } from './db.js'
import { redis } from './lib/infrastructure.js'

if (config.production && !config.frontendOrigin.startsWith('https://')) throw new Error('FRONTEND_ORIGIN must use HTTPS in production')
if (redis) await redis.connect()
const { app } = await import('./app.js')
const server = app.listen(config.port, () => console.log('Musify API listening on port ' + config.port))
server.requestTimeout = 20000
server.headersTimeout = 25000
let closing = false
async function shutdown() {
  if (closing) return
  closing = true
  const timeout = setTimeout(() => process.exit(1), 10000).unref()
  server.close(async () => {
    await prisma.$disconnect()
    if (redis?.isOpen) await redis.quit()
    clearTimeout(timeout)
    process.exit(0)
  })
}
process.on('SIGTERM', shutdown)
process.on('SIGINT', shutdown)
