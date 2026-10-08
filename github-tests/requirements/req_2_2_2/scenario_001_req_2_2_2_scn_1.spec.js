// ARC_BENCH_SEED: team-maintainer-acme-demo-frontend-team.json
const { test, expect } = require('@playwright/test');

test('REQ-2-2-2-SCN-1 add then remove a team member and keep removal after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('team-maintainer');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  const accountMenu = page.getByRole('button', { name: 'Account menu', exact: true });
  await expect(accountMenu).toHaveCount(1);
  await accountMenu.click();
  await page.getByRole('link', { name: 'Your organizations', exact: true }).click();
  await page.getByRole('link', { name: 'Acme Demo', exact: true }).first().click();
  await page.getByRole('link', { name: 'Teams', exact: true }).first().click();
  await page.getByRole('link', { name: 'frontend-team', exact: true }).first().click();
  await page.getByRole('link', { name: 'Members', exact: true }).first().click();

  await expect(page.getByRole('button', { name: 'Remove bob-reviewer', exact: true })).toHaveCount(0);

  await page.getByRole('button', { name: 'Add member', exact: true }).first().click();
  await page.getByLabel('Username', { exact: true }).fill('bob-reviewer');
  await page.getByRole('button', { name: 'Add member', exact: true }).last().click();

  const removeBobReviewer = page.getByRole('button', { name: 'Remove bob-reviewer', exact: true });
  await expect(removeBobReviewer).toBeVisible();

  await removeBobReviewer.click();
  await expect(removeBobReviewer).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('button', { name: 'Remove bob-reviewer', exact: true })).toHaveCount(0);
});
