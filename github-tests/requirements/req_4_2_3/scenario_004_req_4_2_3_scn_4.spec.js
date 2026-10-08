// ARC_BENCH_SEED: acme-docs-src-readme-browse.json
const { test, expect } = require('@playwright/test');

async function openAcmeDocs(page) {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');

  const repoLink = page.getByRole('link', { name: 'acme-docs', exact: true }).first();
  await expect(repoLink).toBeVisible();
  await repoLink.click();

  await expect(page.getByRole('heading', { name: /acme-docs/ }).first()).toBeVisible();
}

test('REQ-4-2-3-SCN-4 repeated no-such-token search from acme-docs shows no code results both times', async ({ page }) => {
  await openAcmeDocs(page);

  const repoSearchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await repoSearchBox.fill('no-such-token');
  await repoSearchBox.press('Enter');

  await page.getByRole('tab', { name: 'Code', exact: true }).click();
  await expect(page.getByText(/no[- ]?code[- ]?results/i).first()).toBeVisible();

  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ }).first()).toBeVisible();

  const repoSearchBoxAgain = page.getByRole('searchbox', { name: 'Search', exact: true });
  await repoSearchBoxAgain.fill('no-such-token');
  await repoSearchBoxAgain.press('Enter');

  await page.getByRole('tab', { name: 'Code', exact: true }).click();
  await expect(page.getByText(/no[- ]?code[- ]?results/i).first()).toBeVisible();
});
