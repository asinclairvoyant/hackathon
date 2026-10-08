// ARC_BENCH_SEED: req-2-3-repo-admin-access-role-team-write.json
const { test, expect } = require('@playwright/test');

test('REQ-2-3-SCN-2 changing an existing team grant from Write to Read keeps exactly one Read row after reload', async ({ page }) => {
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

  const teamRow = page.getByRole('row', { name: /access-role-team/ });
  await expect(teamRow).toHaveCount(1);
  const roleCombo = teamRow.getByRole('combobox', { name: 'Role', exact: true });
  await expect(roleCombo).toHaveValue('Write');

  await roleCombo.click();
  await page.getByRole('option', { name: 'Read', exact: true }).click();
  await teamRow.getByRole('button', { name: 'Save', exact: true }).click();

  await page.reload();
  const persistedRow = page.getByRole('row', { name: /access-role-team/ });
  await expect(persistedRow).toHaveCount(1);
  await expect(persistedRow.getByText('access-role-team', { exact: true })).toBeVisible();
  await expect(persistedRow.getByRole('combobox', { name: 'Role', exact: true })).toHaveValue('Read');
});
