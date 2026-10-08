// ARC_BENCH_SEED: file-management-demo-contributor-write.json
const { test, expect } = require('@playwright/test');

async function signInAsFileContributor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('file-contributor');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText('file-contributor', { exact: true })).toBeVisible();
}

async function openFileManagementDemoCodePage(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('file-management-demo');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'file-management-demo', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /file-management-demo/ }).first()).toBeVisible();
  await page.getByRole('link', { name: 'Code', exact: true }).first().click();
}

test('REQ-4-4-SCN-2 contributor invalid add-file submission is rejected without creating the file', async ({ page }) => {
  await signInAsFileContributor(page);
  await openFileManagementDemoCodePage(page);

  await page
    .getByRole('button', { name: 'Add file', exact: true })
    .or(page.getByRole('link', { name: 'Add file', exact: true }))
    .click();
  await page
    .getByRole('menuitem', { name: 'Create new file', exact: true })
    .or(page.getByRole('button', { name: 'Create new file', exact: true }))
    .or(page.getByRole('link', { name: 'Create new file', exact: true }))
    .click();

  await page.getByLabel('File name', { exact: true }).fill('../invalid.md');
  await page.getByLabel('File contents', { exact: true }).fill('must not be saved');
  await page.getByRole('button', { name: 'Commit changes', exact: true }).click();

  const invalidPathMessage = page.getByText('Invalid file path', { exact: true });
  const requiredMessageMessage = page.getByText('Commit message is required', { exact: true });
  await expect(invalidPathMessage.or(requiredMessageMessage)).toBeVisible();

  await openFileManagementDemoCodePage(page);

  await expect(page.getByRole('link', { name: 'invalid.md', exact: true })).toHaveCount(0);
  await expect(page.getByRole('link', { name: '../invalid.md', exact: true })).toHaveCount(0);
  await expect(page.getByText('must not be saved')).toHaveCount(0);
});
