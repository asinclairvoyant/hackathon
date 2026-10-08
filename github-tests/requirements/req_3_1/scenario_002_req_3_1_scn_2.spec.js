// ARC_BENCH_SEED: acme-demo-org-repos.json
const { test, expect } = require('@playwright/test');

test('REQ-3-1-SCN-2 visitor search does not expose the private repository result', async ({ page }) => {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('secret-research');
  await searchBox.press('Enter');

  await expect(page.getByRole('link', { name: 'secret-research', exact: true })).toHaveCount(0);
});
