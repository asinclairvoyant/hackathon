// ARC_BENCH_SEED: default-branch-demo-admin-viewer.json
const { test, expect } = require('@playwright/test');

const ADMIN_USER = 'default-branch-admin';
const PASSWORD = 'Valid-password-123!';

async function signInAsAdmin(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(ADMIN_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
}

async function openDefaultBranchDemo(page) {
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('default-branch-demo');
  await searchBox.press('Enter');
  const resultLink = page.getByRole('link', { name: 'default-branch-demo', exact: true }).first();
  await expect(resultLink).toBeVisible();
  await resultLink.click();
  await expect(page.getByRole('heading', { name: /default-branch-demo/ }).first()).toBeVisible();
}

async function openCodePage(page) {
  const codeLink = page.getByRole('link', { name: 'Code', exact: true }).first();
  await expect(codeLink).toBeVisible();
  await codeLink.click();
}

test('REQ-4-3-3-SCN-1 administrator changes the default branch to release and main remains available after reopening', async ({ page }) => {
  await signInAsAdmin(page);
  await openDefaultBranchDemo(page);

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('link', { name: 'Branches', exact: true }).click();

  const defaultBranchSelect = page.getByRole('combobox', { name: 'Default branch', exact: true });
  await expect(defaultBranchSelect).toBeVisible();
  await expect(defaultBranchSelect.locator('option', { hasText: 'main' })).toHaveCount(1);
  await expect(defaultBranchSelect.locator('option', { hasText: 'release' })).toHaveCount(1);
  await defaultBranchSelect.selectOption('release');

  const updateButton = page.getByRole('button', { name: /^Update( default branch)?$/ });
  await expect(updateButton).toBeEnabled();
  await updateButton.click();

  const confirmButton = page.getByRole('button', { name: 'Confirm', exact: true });
  await expect(confirmButton).toBeVisible();
  await confirmButton.click();

  await page.goto('/');
  await openDefaultBranchDemo(page);
  await openCodePage(page);

  const branchButton = page.getByRole('button', { name: 'Branch release', exact: true });
  await expect(branchButton).toBeVisible();
  await expect(page.getByRole('link', { name: 'release-notes.md', exact: true })).toBeVisible();

  await branchButton.click();
  const mainOption = page.getByRole('option', { name: 'main', exact: true });
  await expect(mainOption).toBeVisible();
  await mainOption.click();
  await expect(page.getByRole('button', { name: 'Branch main', exact: true })).toBeVisible();
  await expect(page.getByRole('link', { name: 'README.md', exact: true })).toBeVisible();
});
