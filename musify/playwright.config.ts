import { defineConfig } from '@playwright/test'
export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  retries: process.env.CI ? 1 : 0,
  use: { baseURL: 'http://127.0.0.1:5175', headless: true, trace: 'retain-on-failure' },
  webServer: [
    { command: 'npm run frontend:dev -- --host 127.0.0.1 --port 5175 --strictPort', url: 'http://127.0.0.1:5175', reuseExistingServer: !process.env.CI, env: { VITE_API_BASE_URL: 'http://127.0.0.1:4001' } },
    ...(process.env.TEST_DATABASE_URL ? [{ command: 'node backend/dist/server.js', url: 'http://127.0.0.1:4001/health', reuseExistingServer: false, env: { DATABASE_URL: process.env.TEST_DATABASE_URL, PORT: '4001', NODE_ENV: 'test', FRONTEND_ORIGIN: 'http://127.0.0.1:5175' } }] : []),
  ],
})
