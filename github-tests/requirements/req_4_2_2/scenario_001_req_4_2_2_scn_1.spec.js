// ARC_BENCH_SEED: acme-docs-search-diff-alice-dev.json
const { test, expect } = require('@playwright/test');

async function openSeededCommitEntry(page) {
  await page.goto('/');

  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');

  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Commits' }).first().click();
  await page.getByRole('link', { name: /Implement search indexing/ }).first().click();
}

test('REQ-4-2-2-SCN-1 visitor inspects the commit diff for src/search.ts without signing in', async ({ page }) => {
  await openSeededCommitEntry(page);

  await expect(page.getByText('Implement search indexing').first()).toBeVisible();

  await expect(page.getByText('Changed files').first()).toBeVisible();
  await expect(page.getByText('src/search.ts').first()).toBeVisible();
  await expect(page.getByText(/\d+\s+additions?/i).first()).toBeVisible();
  await expect(page.getByText(/\d+\s+deletions?/i).first()).toBeVisible();
});
