// ARC_BENCH_SEED: req-6-2-4-draft-onboarding-acme-docs.json
const { test, expect } = require('@playwright/test');

const AUTHOR_USER = 'draft-author';
const PASSWORD = 'Valid-password-123!';
const PR_TITLE = 'Draft onboarding update';
const BASE_BRANCH = 'main';
const COMPARE_BRANCH = 'draft-feature';

async function signInAsAuthor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(AUTHOR_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText(AUTHOR_USER, { exact: true })).toBeVisible();
}

async function openDraftPullRequest(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await page.getByRole('link', { name: 'Pull requests', exact: true }).first().click();

  await page.getByRole('link', { name: 'Draft', exact: true }).click();
  await page.getByRole('link', { name: PR_TITLE, exact: true }).click();
  await expect(page.getByRole('heading', { name: PR_TITLE, exact: true })).toBeVisible();
}

test('REQ-6-2-4-SCN-2 draft author marks the Draft pull request ready for review and Open persists after reload', async ({ page }) => {
  await signInAsAuthor(page);
  await openDraftPullRequest(page);

  await expect(
    page.getByText('Draft', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Ready for review', exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Ready for review', exact: true }).click();

  const confirmButton = page.getByRole('button', { name: 'Confirm', exact: true });
  try {
    await confirmButton.waitFor({ state: 'visible', timeout: 3000 });
    await confirmButton.click();
  } catch {
    // No confirmation dialog is shown: the transition already happened.
  }

  await expect(page.getByRole('heading', { name: PR_TITLE, exact: true })).toBeVisible();
  await expect(
    page.getByText('Open', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.getByText('Draft', { exact: true })).not.toBeVisible();
  await expect(page.getByText(COMPARE_BRANCH, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(BASE_BRANCH, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/ready for review/i).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: PR_TITLE, exact: true })).toBeVisible();
  await expect(
    page.getByText('Open', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
});
