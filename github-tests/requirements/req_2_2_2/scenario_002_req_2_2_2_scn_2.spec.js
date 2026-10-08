// ARC_BENCH_SEED: team-maintainer-acme-demo-team-hierarchy.json
const { test, expect } = require('@playwright/test');

test('REQ-2-2-2-SCN-2 cyclic parent selection is rejected and saved parent remains after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('team-maintainer');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('link', { name: 'Your organizations', exact: true }).click();
  await page.getByRole('link', { name: 'Acme Demo', exact: true }).first().click();
  await page.getByRole('link', { name: 'Teams', exact: true }).first().click();
  await page.getByRole('link', { name: 'frontend-team', exact: true }).first().click();
  await page.getByRole('link', { name: 'Settings', exact: true }).first().click();

  const parentTeam = page.getByLabel('Parent team', { exact: true });
  await expect(parentTeam).toHaveCount(1);
  await expect(parentTeam).toHaveValue('platform-team');

  await parentTeam.click();
  await page.getByRole('option', { name: 'frontend-child', exact: true }).click();
  await page.getByRole('button', { name: 'Save', exact: true }).click();

  await expect(page.getByText('Cyclic team hierarchy is not allowed', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByLabel('Parent team', { exact: true })).toHaveValue('platform-team');
});
