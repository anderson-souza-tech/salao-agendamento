import { defineConfig } from '@playwright/test';

// Mesmo banco dos testes de integração: não rode os dois ao mesmo tempo.
export const TEST_URL = 'mysql://salao:salao_local@127.0.0.1:3307/salao_test';
const PORT = 3200;

export default defineConfig({
  testDir: 'e2e',
  globalSetup: './e2e/global-setup.ts',
  workers: 1,
  timeout: 30_000,
  reporter: 'list',
  use: { baseURL: `http://localhost:${PORT}`, channel: 'chrome', viewport: { width: 360, height: 740 }, locale: 'pt-BR' },
  webServer: {
    command: `npm run build && npx next start -p ${PORT}`,
    url: `http://localhost:${PORT}/`,
    reuseExistingServer: false,
    timeout: 180_000,
    env: { DATABASE_URL: TEST_URL, APP_URL: `http://localhost:${PORT}`, PAYMENTS_MODE: 'fake', MP_WEBHOOK_SECRET: 'segredo-de-teste', MAIL_MODE: 'file' },
  },
});
