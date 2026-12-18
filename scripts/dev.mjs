import { spawn } from 'node:child_process'
import { fileURLToPath } from 'node:url'
import path from 'node:path'

const root = fileURLToPath(new URL('../', import.meta.url))
const frontend = path.join(root, 'musify')
let stopping = false
const children = []
function stop(code = 0) {
  if (stopping) return
  stopping = true
  for (const child of children) child.kill('SIGTERM')
  process.exitCode = code
}
function start(label, args, cwd, env = {}) {
  const child = spawn(process.execPath, args, { cwd, stdio: 'inherit', env: { ...process.env, ...env }, windowsHide: true })
  children.push(child)
  child.on('error', error => { console.error(`${label}: ${error.message}`); stop(1) })
  child.on('exit', code => { if (!stopping) { console.error(`${label} stopped. Stopping Musify.`); stop(code || 1) } })
}
// Direct Node processes make startup/cleanup work in both PowerShell and POSIX shells.
start('API', ['--import', 'tsx', 'src/server.ts'], path.join(frontend, 'backend'), { PORT: '4000' })
const args = process.argv.slice(2)
start('Frontend', [path.join(frontend, 'node_modules/vite/bin/vite.js'), '--host=127.0.0.1', '--port=5174', '--strictPort', ...args], frontend,
  { VITE_API_BASE_URL: '' })
process.on('SIGINT', () => stop())
process.on('SIGTERM', () => stop())
