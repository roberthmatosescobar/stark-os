import { test } from '@playwright/test';
test('red al abrir', async ({ page }) => {
  const reqs: string[] = [];
  const t0 = Date.now();
  page.on('requestfinished', async (r) => { const t = await r.timing(); reqs.push(`${Date.now() - t0}ms ${r.method()} ${new URL(r.url()).pathname} ${Math.round(t.responseEnd)}ms`); });
  await page.goto('/');
  await page.waitForLoadState('networkidle');
  console.log(reqs.join('\n'));
});
