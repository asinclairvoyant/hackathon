// ARC_BENCH_SEED: acme-docs-history-alice-dev.json
const { test, expect } = require('@playwright/test');

test('REQ-4-2-1-SCN-1 visitor opens acme-docs commit history and sees the Document search flow record', async ({ page }) => {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');

  const resultLink = page.getByRole('link', { name: 'acme-docs', exact: true }).first();
  await expect(resultLink).toBeVisible();
  await resultLink.click();

  const commitsLink = page.getByRole('link', { name: /Commits/ });
  await expect(commitsLink).toBeVisible();
  await commitsLink.click();

  await expect(page.getByText('Document search flow').first()).toBeVisible();
  await expect(page.getByText('alice-dev').first()).toBeVisible();
  await expect(page.getByText(/ago/).first()).toBeVisible();
});
