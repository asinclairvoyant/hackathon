// ARC_BENCH_SEED: fork-user-acme-docs-source.json
const { test, expect } = require('@playwright/test');

const FORK_USER = 'fork-user';
const PASSWORD = 'Valid-password-123!';

async function signInAsForkUser(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(FORK_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByRole('link', { name: 'New repository', exact: true })).toBeVisible();
}

async function openSourceRepository(page) {
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ })).toBeVisible();
}

async function openForkForm(page) {
  await page.getByRole('button', { name: 'Fork', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Create fork', exact: true })).toBeVisible();
  await expect(page.getByLabel('Repository name', { exact: true })).toBeVisible();
}

async function createFork(page, name, { private: privateFork = false } = {}) {
  await openForkForm(page);
  await page.getByLabel('Repository name', { exact: true }).fill(name);
  if (privateFork) {
    await page.getByLabel('Private', { exact: true }).check();
  }
  await page.getByRole('button', { name: 'Create fork', exact: true }).click();
}

async function codeFileEntryNames(page) {
  await page.getByRole('link', { name: 'Code', exact: true }).first().click();
  const fileLinks = page
    .getByRole('link')
    .filter({ hasNotText: 'Code' })
    .filter({ hasNotText: 'Issues' })
    .filter({ hasNotText: 'Pull requests' })
    .filter({ hasNotText: 'Settings' })
    .filter({ hasNotText: 'acme-docs' })
    .filter({ hasNotText: 'acme-demo' })
    .filter({ hasNotText: 'Acme Demo' })
    .filter({ hasNotText: 'fork-user' });
  const names = (await fileLinks.allTextContents()).map((text) => text.trim()).filter(Boolean).sort();
  return names;
}

test('REQ-3-2-2-SCN-1 forks public acme-docs into the fork-user personal namespace and opens the fork overview', async ({ page }) => {
  await signInAsForkUser(page);
  await openSourceRepository(page);

  await createFork(page, 'acme-docs-fork-overview');

  await expect(page.getByRole('heading', { name: /acme-docs-fork-overview/ })).toBeVisible();
  await expect(page.getByText(FORK_USER, { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Forked from acme-docs/i).first()).toBeVisible();
  await expect(page.getByRole('link', { name: /acme-docs/ }).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: /acme-docs-fork-overview/ })).toBeVisible();
  await expect(page.getByText(/Forked from acme-docs/i).first()).toBeVisible();
});

test('REQ-3-2-2-SCN-1 fork default branch contains the accessible files from the source repository', async ({ page }) => {
  await signInAsForkUser(page);
  await openSourceRepository(page);

  await createFork(page, 'acme-docs-fork-content');

  const forkFiles = await codeFileEntryNames(page);

  await page.goto('/');
  await openSourceRepository(page);
  const sourceFiles = await codeFileEntryNames(page);

  expect(forkFiles).toEqual(sourceFiles);
});

test('REQ-3-2-2-SCN-1 fork persists in the target owner repository list and leaves the source repository unchanged', async ({ page }) => {
  await signInAsForkUser(page);
  await openSourceRepository(page);

  await createFork(page, 'acme-docs-fork-list');

  await expect(page.getByRole('heading', { name: /acme-docs-fork-list/ })).toBeVisible();

  await page.getByRole('link', { name: FORK_USER, exact: true }).first().click();
  await page.getByRole('link', { name: 'Repositories', exact: true }).first().click();
  await expect(page.getByRole('link', { name: /acme-docs-fork-list/ }).first()).toBeVisible();

  await page.getByRole('link', { name: /acme-docs-fork-list/ }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs-fork-list/ })).toBeVisible();
  await expect(page.getByText(/Forked from acme-docs/i).first()).toBeVisible();

  await page.getByRole('link', { name: /acme-docs/ }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ })).toBeVisible();
  await expect(page.getByRole('heading', { name: /acme-docs-fork-list/ })).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Fork', exact: true })).toBeVisible();
});

test('REQ-3-2-2-SCN-1 public source repository may be forked as Private', async ({ page }) => {
  await signInAsForkUser(page);
  await openSourceRepository(page);

  await createFork(page, 'acme-docs-fork-private', { private: true });

  await expect(page.getByRole('heading', { name: /acme-docs-fork-private/ })).toBeVisible();
  await expect(page.getByText('Private', { exact: true }).first()).toBeVisible();
  await expect(page.getByText(/Forked from acme-docs/i).first()).toBeVisible();

  await page.reload();
  await expect(page.getByRole('heading', { name: /acme-docs-fork-private/ })).toBeVisible();
  await expect(page.getByText('Private', { exact: true }).first()).toBeVisible();
});
