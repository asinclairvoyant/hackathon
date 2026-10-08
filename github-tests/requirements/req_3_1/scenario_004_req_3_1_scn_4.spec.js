// ARC_BENCH_SEED: acme-demo-org-repos.json
const { test, expect } = require('@playwright/test');

test('REQ-3-1-SCN-4 repository overview reached from search stays visible after reload', async ({ page }) => {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');

  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: /acme-docs/ })).toBeVisible();
});
