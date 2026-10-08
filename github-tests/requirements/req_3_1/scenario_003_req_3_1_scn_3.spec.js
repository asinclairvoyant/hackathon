// ARC_BENCH_SEED: acme-demo-org-repos.json
const { test, expect } = require('@playwright/test');

test('REQ-3-1-SCN-3 visitor search for an unknown repository shows a no-results message', async ({ page }) => {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('no-such-repository');
  await searchBox.press('Enter');

  await expect(page.getByText(/No results|No repositories/).first()).toBeVisible();
});
