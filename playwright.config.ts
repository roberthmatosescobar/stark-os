import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: 'tests/e2e',
  timeout: 60_000,
  workers: 1,
  fullyParallel: false,
  reporter: [['list']],
  globalSetup: './tests/e2e/global-setup.ts',
  use: {
    baseURL: 'http://localhost:8792',
    // iPhone 13 Pro Max: 428 × 926 puntos, escala 3.
    viewport: { width: 428, height: 926 },
    deviceScaleFactor: 3,
    isMobile: true,
    hasTouch: true,
    locale: 'es-PE',
    timezoneId: 'America/Lima',
    colorScheme: 'dark',
    // NAVEGADOR=webkit: el motor de Safari (iPhone), para las pruebas de diseño en la CI.
    ...(process.env.NAVEGADOR === 'webkit'
      ? { browserName: 'webkit' as const }
      : {
          launchOptions: process.env.CHROME_PATH ? { executablePath: process.env.CHROME_PATH } : undefined,
          channel: process.env.CHROME_PATH ? undefined : 'chromium',
        }),
  },
});
