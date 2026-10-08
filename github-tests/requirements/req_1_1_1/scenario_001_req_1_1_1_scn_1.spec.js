const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: empty-initial-state.json

async function openRegistrationPage(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByRole('link', { name: 'Create an account', exact: true }).click();
}

test('REQ-1-1-1: Register a New GitHub Account - Scenario 1', async ({ page }) => {
  await openRegistrationPage(page);

  await expect(page.getByLabel('Username', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Email', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Confirm password', { exact: true })).toBeVisible();
  await expect(page.getByRole('checkbox', { name: 'Agree to the terms', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create account', exact: true })).toBeVisible();

  await page.getByLabel('Username', { exact: true }).fill('nora-demo');
  await page.getByLabel('Email', { exact: true }).fill('nora.demo@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByLabel('Confirm password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('checkbox', { name: 'Agree to the terms', exact: true }).check();
  await page.getByRole('button', { name: 'Create account', exact: true }).click();

  await expect(page.getByLabel('Username or email', { exact: true })).toBeVisible();
  await expect(page.getByLabel('Password', { exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Sign in', exact: true })).toBeVisible();

  await page.getByLabel('Username or email', { exact: true }).fill('nora.demo@example.test');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();

  await expect(page.getByText('nora-demo').first()).toBeVisible();

  await page.reload();
  await expect(page.getByText('nora-demo').first()).toBeVisible();
});
