import { spawnSync } from 'node:child_process'
import { fileURLToPath } from 'node:url'

const frontend = fileURLToPath(new URL('../', import.meta.url))
// Vercel proxies /api to Railway. Override old dashboard/local API origins so
// secure session cookies remain on the website's own origin.
for (const [script, ...args] of [
  ['typescript/bin/tsc', '--noEmit', '-p', 'tsconfig.json'],
  ['vite/bin/vite.js', 'build'],
]) {
  const result = spawnSync(process.execPath, [fileURLToPath(new URL('../node_modules/' + script, import.meta.url)), ...args], {
    cwd: frontend, stdio: 'inherit', windowsHide: true,
    env: { ...process.env, VITE_API_BASE_URL: '' },
  })
  if (result.error) throw result.error
  if (result.status !== 0) process.exit(result.status || 1)
}
