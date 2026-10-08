// ARC_BENCH_SEED: acme-demo-org-repos.json
const { test, expect } = require('@playwright/test');

test('REQ-3-1-SCN-1 visitor searches for a public repository and opens it from the results', async ({ page }) => {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');

  const resultLink = page.getByRole('link', { name: 'acme-docs', exact: true });
  await expect(resultLink.first()).toBeVisible();
  await resultLink.first().click();

  await expect(page.getByRole('heading', { name: /acme-docs/ })).toBeVisible();
});
