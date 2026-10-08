// ARC_BENCH_SEED: req-3-4-collaborator-read-access.json
const { test, expect } = require('@playwright/test');

const COLLABORATOR = 'collaborator';
const PASSWORD = 'Valid-password-123!';

async function signInAsCollaborator(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(COLLABORATOR);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
}

async function openVisibilityDemo(page) {
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('visibility-demo');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'visibility-demo', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /visibility-demo/ }).first()).toBeVisible();
}

test('REQ-3-4-SCN-2 non-admin collaborator does not see an actionable Change visibility button', async ({ page }) => {
  await signInAsCollaborator(page);
  await openVisibilityDemo(page);

  const settingsLink = page.getByRole('link', { name: 'Settings', exact: true });
  if (await settingsLink.first().isVisible()) {
    await settingsLink.first().click();
  }

  const changeVisibilityButton = page.getByRole('button', { name: 'Change visibility', exact: true });
  if (await changeVisibilityButton.count() > 0) {
    await expect(changeVisibilityButton.first()).toBeDisabled();
  }
});
