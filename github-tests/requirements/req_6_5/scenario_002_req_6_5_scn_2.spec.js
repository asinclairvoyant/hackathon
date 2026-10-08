// ARC_BENCH_SEED: req-6-5-blocked-pr-acme-docs.json
const { test, expect } = require('@playwright/test');

const MAINTAINER_USER = 'pr-maintainer';
const PASSWORD = 'Valid-password-123!';
const PR_TITLE = 'Blocked onboarding PR';

async function signInAsMaintainer(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(MAINTAINER_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText(MAINTAINER_USER, { exact: true })).toBeVisible();
}

async function openBlockedPullRequest(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Pull requests', exact: true }).first().click();
  await page.getByRole('link', { name: PR_TITLE, exact: true }).click();
  await expect(page.getByRole('heading', { name: PR_TITLE, exact: true })).toBeVisible();
}

test('REQ-6-5-SCN-2 blocked PR keeps a disabled Merge pull request button with the protection explanation and unchanged PR and branch', async ({ page }) => {
  await signInAsMaintainer(page);
  await openBlockedPullRequest(page);

  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();

  const mergeButton = page.getByRole('button', { name: 'Merge pull request', exact: true });
  await expect(mergeButton).toBeVisible();
  await expect(mergeButton).toBeDisabled();
  await expect(page.getByText('Review required by branch protection').first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: PR_TITLE, exact: true })).toBeVisible();
  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Merge pull request', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Merge pull request', exact: true })).toBeDisabled();
  await expect(page.getByText('Review required by branch protection').first()).toBeVisible();

  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Code', exact: true }).first().click();

  await expect(page.getByRole('link', { name: 'blocked-onboarding.md', exact: true })).toHaveCount(0);
  await page.getByRole('link', { name: 'src', exact: true }).first().click();
  await page.getByRole('link', { name: 'README.md', exact: true }).first().click();
  await expect(page.getByText('Document search flow').first()).toBeVisible();
});
