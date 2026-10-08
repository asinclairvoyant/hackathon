// ARC_BENCH_SEED: acme-demo-public-acme-docs.json
const { test, expect } = require('@playwright/test');

test('REQ-3-3-SCN-1 visitor opens the public acme-docs repository overview and it persists after reload', async ({ page }) => {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');

  const resultLink = page.getByRole('link', { name: 'acme-docs', exact: true }).first();
  await expect(resultLink).toBeVisible();
  await resultLink.click();

  const overviewHeading = page.getByRole('heading', { name: /acme-docs/ }).first();
  await expect(overviewHeading).toBeVisible();
  await expect(page.getByText('Public', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: 'Code', exact: true }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: /acme-docs/ }).first()).toBeVisible();
});
