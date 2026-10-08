// ARC_BENCH_SEED: req-2-3-repo-admin-frontend-team-no-access.json
const { test, expect } = require('@playwright/test');

test('REQ-2-3-SCN-1 adding a team with Write access shows the exact team name and Write role and persists after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('repo-admin');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);

  await page.goto('/organizations/acme-demo/repositories/acme-docs');
  await expect(page.getByRole('heading', { name: /acme-docs/ })).toBeVisible();

  await page.getByRole('link', { name: 'Settings', exact: true }).click();
  await page.getByRole('link', { name: 'Manage access', exact: true }).click();
  await expect(page.getByText('Add people or teams', { exact: true }).first()).toBeVisible();
  await page.getByText('Add people or teams', { exact: true }).first().click();

  const picker = page.getByRole('dialog');
  await expect(picker.getByLabel('Search', { exact: true })).toBeVisible();
  await picker.getByLabel('Search', { exact: true }).fill('frontend-team');
  await page.getByRole('option', { name: 'frontend-team', exact: true }).click();
  await picker.getByLabel('Role', { exact: true }).click();
  await page.getByRole('option', { name: 'Write', exact: true }).click();
  await picker.getByRole('button', { name: 'Add', exact: true }).click();

  const teamRow = page.getByRole('row', { name: /frontend-team/ });
  await expect(teamRow).toHaveCount(1);
  await expect(teamRow.getByText('frontend-team', { exact: true })).toBeVisible();
  await expect(teamRow.getByRole('combobox', { name: 'Role', exact: true })).toHaveValue('Write');

  await page.reload();
  const persistedRow = page.getByRole('row', { name: /frontend-team/ });
  await expect(persistedRow).toHaveCount(1);
  await expect(persistedRow.getByText('frontend-team', { exact: true })).toBeVisible();
  await expect(persistedRow.getByRole('combobox', { name: 'Role', exact: true })).toHaveValue('Write');
});
