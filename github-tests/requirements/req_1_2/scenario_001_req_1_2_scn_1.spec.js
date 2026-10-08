// ARC_BENCH_SEED: alice-dev-account.json
const { test, expect } = require('@playwright/test');

async function signInAsAlice(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('alice-dev');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
}

test('REQ-1-2-SCN-1 cancel keeps the session and page; confirm sign out returns to the unauthenticated state', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(0);

  await signInAsAlice(page);

  const accountMenu = page.getByRole('button', { name: 'Account menu', exact: true });
  await expect(accountMenu).toHaveCount(1);
  await expect(accountMenu).toBeVisible();
  await expect(page.getByText('alice-dev', { exact: true })).toBeVisible();
  const protectedPath = new URL(page.url()).pathname;

  await accountMenu.click();
  const signOutLink = page.getByRole('link', { name: 'Sign out', exact: true });
  await expect(signOutLink).toHaveCount(1);
  await signOutLink.click();

  const dialog = page.getByRole('dialog', { name: 'Sign out', exact: true });
  await expect(dialog).toBeVisible();
  await expect(dialog).toContainText(/current browser session/i);
  const confirmButton = page.getByRole('button', { name: 'Confirm sign out', exact: true });
  const cancelButton = page.getByRole('button', { name: 'Cancel', exact: true });
  await expect(confirmButton).toBeVisible();
  await expect(cancelButton).toBeVisible();

  await cancelButton.click();
  await expect(dialog).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
  await expect(page.getByText('alice-dev', { exact: true })).toBeVisible();
  await page.goto(protectedPath);
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(1);
  await expect(page.getByText('alice-dev', { exact: true })).toBeVisible();

  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('link', { name: 'Sign out', exact: true }).click();
  await confirmButton.click();

  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(0);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(0);
});

test('REQ-1-2-SCN-1 after sign out, refresh, back navigation, and direct reopen require re-authentication', async ({ page }) => {
  await page.goto('/');
  await signInAsAlice(page);

  const protectedPath = new URL(page.url()).pathname;

  await page.getByRole('button', { name: 'Account menu', exact: true }).click();
  await page.getByRole('link', { name: 'Sign out', exact: true }).click();
  await page.getByRole('button', { name: 'Confirm sign out', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(0);

  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(0);

  await page.reload();
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(0);

  await page.goto(protectedPath);
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(0);

  await page.goBack();
  await expect(page.getByRole('link', { name: 'Sign in', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Account menu', exact: true })).toHaveCount(0);
});
