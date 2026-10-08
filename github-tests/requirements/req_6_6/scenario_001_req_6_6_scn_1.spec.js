// ARC_BENCH_SEED: req-6-6-closable-pr-author.json
const { test, expect } = require('@playwright/test');

async function signInAsPrAuthor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('pr-author');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('pr-author', { exact: true })).toBeVisible();
}

async function openClosableOnboardingPr(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Pull requests', exact: true }).first().click();
  await page.getByRole('link', { name: 'Closable onboarding PR', exact: true }).first().click();
}

test('REQ-6-6-SCN-1 pr-author closes and reopens the pull request and Close pull request is available again after reload', async ({ page }) => {
  await signInAsPrAuthor(page);
  await openClosableOnboardingPr(page);

  await expect(
    page.getByRole('heading', { name: 'Closable onboarding PR', exact: true }),
  ).toBeVisible();
  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();

  const closeButton = page.getByRole('button', { name: 'Close pull request', exact: true });
  await expect(closeButton).toBeVisible();
  await closeButton.click();

  await expect(page.getByRole('button', { name: 'Close pull request', exact: true })).toHaveCount(0);
  await expect(page.getByText('Closed', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Reopen pull request', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Reopen pull request', exact: true }).click();

  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close pull request', exact: true })).toBeVisible();

  await page.reload();

  await expect(page.getByText('Open', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('button', { name: 'Close pull request', exact: true })).toBeVisible();
});
