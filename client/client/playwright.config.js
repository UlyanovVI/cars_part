// Положить в client/client рядом с package.json
import { defineConfig, devices } from '@playwright/test'

export default defineConfig({
  testDir: './e2e',
  reporter: [['list'], ['html', { open: 'never' }]],
  use: {
    baseURL: 'http://127.0.0.1:5173', // Vite; запросы к /api проксируются на сервер (порт 3000)
    trace: 'on',                      // запись хода теста (шкала времени, как в Playwright UI)
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
})
