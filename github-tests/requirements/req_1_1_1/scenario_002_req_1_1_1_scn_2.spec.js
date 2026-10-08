const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: empty-initial-state.json

async function openRegistrationPage(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Create an account', exact: true }).click();
}

test('REQ-1-1-1: Register a New GitHub Account - Scenario 2', async ({ page }) => {
  await openRegistrationPage(page);

  await page.getByLabel('Username', { exact: true }).fill('-invalid-demo');
  await page.getByLabel('Email', { exact: true }).fill('invalid.username@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByLabel('Confirm password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('checkbox', { name: 'Agree to the terms', exact: true }).check();
  await page.getByRole('button', { name: 'Create account', exact: true }).click();

  await expect(page.getByText('Username format is invalid')).toBeVisible();
  await expect(page.getByLabel('Username', { exact: true })).toHaveValue('-invalid-demo');
  await expect(page.getByLabel('Email', { exact: true })).toHaveValue('invalid.username@example.test');

  await expect(page.getByRole('button', { name: 'Create account', exact: true })).toBeVisible();
  await expect(page.getByLabel('Username or email', { exact: true })).not.toBeVisible();

  await expect(page.getByLabel('Email', { exact: true })).toBeEnabled();
  await expect(page.getByLabel('Password', { exact: true })).toBeEnabled();
  await expect(page.getByLabel('Confirm password', { exact: true })).toBeEnabled();
  await expect(page.getByRole('checkbox', { name: 'Agree to the terms', exact: true })).toBeEnabled();
  await expect(page.getByLabel('Password', { exact: true })).toHaveValue('');
  await expect(page.getByLabel('Confirm password', { exact: true })).toHaveValue('');
});
