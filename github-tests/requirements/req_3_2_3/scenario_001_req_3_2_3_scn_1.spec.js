// ARC_BENCH_SEED: acme-demo-public-acme-docs.json
const { test, expect } = require('@playwright/test');

test.use({ permissions: ['clipboard-read', 'clipboard-write'] });

test('REQ-3-2-3-SCN-1 visitor copies the HTTPS clone value of acme-docs and keeps the repository heading visible', async ({ page }) => {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();

  const overviewHeading = page.getByRole('heading', { name: /acme-docs/ }).first();
  await expect(overviewHeading).toBeVisible();

  await page.getByRole('button', { name: 'Code', exact: true }).click();
  await page.getByRole('tab', { name: 'HTTPS', exact: true }).click();
  await page.getByRole('button', { name: /copy/i }).click();

  const copiedValue = await page.evaluate(() => navigator.clipboard.readText());
  expect(copiedValue).toContain('acme-docs');

  await expect(page.getByText('Copied', { exact: true }).first()).toBeVisible();
  await expect(overviewHeading).toBeVisible();
});
