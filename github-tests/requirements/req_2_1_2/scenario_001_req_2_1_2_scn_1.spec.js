// ARC_BENCH_SEED: org-owner-account.json
const { test, expect } = require('@playwright/test');

test('REQ-2-1-2-SCN-1 create organization mobile-guild and keep it after reload', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();

  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('org-owner');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  const accountMenu = page.getByRole('button', { name: 'Account menu', exact: true });
  await expect(accountMenu).toHaveCount(1);
  await accountMenu.click();

  const yourOrganizationsLink = page.getByRole('link', { name: 'Your organizations', exact: true });
  await expect(yourOrganizationsLink).toHaveCount(1);
  await yourOrganizationsLink.click();

  const newOrganizationLink = page.getByRole('link', { name: 'New organization', exact: true });
  await expect(newOrganizationLink).toHaveCount(1);
  await newOrganizationLink.click();

  await page.getByLabel('Organization name', { exact: true }).fill('mobile-guild');
  await page.getByLabel('Display name', { exact: true }).fill('Mobile Guild');
  await page.getByRole('button', { name: 'Create organization', exact: true }).click();

  const orgHeading = page.getByRole('heading', { name: /mobile-guild/ });
  await expect(orgHeading).toBeVisible();

  await page.reload();
  await expect(orgHeading).toBeVisible();
});
