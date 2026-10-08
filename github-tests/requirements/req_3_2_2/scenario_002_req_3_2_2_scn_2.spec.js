// ARC_BENCH_SEED: fork-user-existing-fork-acme-docs.json
const { test, expect } = require('@playwright/test');

const FORK_USER = 'fork-user';
const PASSWORD = 'Valid-password-123!';

async function signInAsForkUser(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(FORK_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'New repository', exact: true })).toBeVisible();
}

async function openSourceRepository(page) {
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ })).toBeVisible();
}

test('REQ-3-2-2-SCN-2 existing fork name in the target namespace shows a repository-name conflict and creates no fork', async ({ page }) => {
  await signInAsForkUser(page);
  await openSourceRepository(page);

  await page.getByRole('button', { name: 'Fork', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Create fork', exact: true })).toBeVisible();
  await page.getByLabel('Repository name', { exact: true }).fill('acme-docs-fork');
  await page.getByRole('button', { name: 'Create fork', exact: true }).click();

  await expect(page.getByText(/already exists|conflict|in use/i).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create fork', exact: true })).toBeVisible();
  await expect(page.getByText(/Forked from/i)).toHaveCount(0);
});
