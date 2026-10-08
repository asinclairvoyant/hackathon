// ARC_BENCH_SEED: repo-owner-personal-acme-docs.json
const { test, expect } = require('@playwright/test');

async function signInAsRepoOwner(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill('repo-owner');
  await page.getByLabel('Password', { exact: true }).fill('Valid-password-123!');
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'New repository', exact: true })).toBeVisible();
}

async function openNewRepositoryForm(page) {
  await page.getByRole('link', { name: 'New repository', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Create repository', exact: true })).toBeVisible();
}

async function createPrivateRepositoryWithReadme(page) {
  await page.getByLabel('Repository name', { exact: true }).fill('playwright-repo');
  await page.getByLabel('Description', { exact: true }).fill('Repository created by Playwright');
  await page.getByLabel('Private', { exact: true }).check();
  await page.getByLabel('Add a README file', { exact: true }).check();
  await page.getByRole('button', { name: 'Create repository', exact: true }).click();
}

test('REQ-3-2-1-SCN-1 creates a private repository with README and description in the default personal namespace', async ({ page }) => {
  await signInAsRepoOwner(page);
  await openNewRepositoryForm(page);

  await createPrivateRepositoryWithReadme(page);

  await expect(page.getByRole('heading', { name: /playwright-repo/ })).toBeVisible();
  await expect(page.getByText('repo-owner', { exact: true }).first()).toBeVisible();
  await expect(page.getByText('Private', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /README/ }).first()).toBeVisible();
  await expect(page.getByText('Repository created by Playwright', { exact: true })).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: /playwright-repo/ })).toBeVisible();
  await expect(page.getByText('Private', { exact: true }).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /README/ }).first()).toBeVisible();
  await expect(page.getByText('Repository created by Playwright', { exact: true })).toBeVisible();
});

test('REQ-3-2-1-SCN-1 initialized repository keeps its README and single initialization commit after refresh', async ({ page }) => {
  await signInAsRepoOwner(page);
  await openNewRepositoryForm(page);

  await createPrivateRepositoryWithReadme(page);

  await page.getByRole('link', { name: 'Code', exact: true }).first().click();
  await expect(page.getByRole('link', { name: /README/ }).first()).toBeVisible();
  await expect(page.getByText(/1 commit/i).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('link', { name: /README/ }).first()).toBeVisible();
  await expect(page.getByText(/1 commit/i).first()).toBeVisible();
});

test('REQ-3-2-1-SCN-1 created repository appears in the target owner repository list', async ({ page }) => {
  await signInAsRepoOwner(page);
  await openNewRepositoryForm(page);

  await createPrivateRepositoryWithReadme(page);

  await page.getByRole('link', { name: 'repo-owner', exact: true }).first().click();
  await page.getByRole('link', { name: 'Repositories', exact: true }).first().click();
  await expect(page.getByRole('link', { name: /playwright-repo/ }).first()).toBeVisible();
});
