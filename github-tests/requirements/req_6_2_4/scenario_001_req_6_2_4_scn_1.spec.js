// ARC_BENCH_SEED: req-6-2-2-compare-acme-docs.json
const { test, expect } = require('@playwright/test');

const CONTRIBUTOR_USER = 'pr-contributor';
const PASSWORD = 'Valid-password-123!';
const DRAFT_TITLE = 'Draft search indexing';

async function signInAsContributor(page) {
  await page.goto('/');
  await page.getByRole('link', { name: 'Sign in', exact: true }).click();
  await page.getByLabel('Username or email', { exact: true }).fill(CONTRIBUTOR_USER);
  await page.getByLabel('Password', { exact: true }).fill(PASSWORD);
  await page.getByRole('button', { name: 'Sign in', exact: true }).click();
  await expect(page.getByText(CONTRIBUTOR_USER, { exact: true })).toBeVisible();
}

async function openNewPullRequestComparison(page) {
  await page.goto('/');
  const searchBox = page.getByRole('searchbox', { name: 'Search', exact: true });
  await searchBox.fill('acme-docs');
  await searchBox.press('Enter');
  await page.getByRole('link', { name: 'acme-docs', exact: true }).first().click();
  await expect(page.getByRole('heading', { name: /acme-docs/ }).first()).toBeVisible();

  await page.getByRole('link', { name: 'Pull requests', exact: true }).first().click();

  const newPullRequest = page.getByRole('link', { name: 'New pull request', exact: true }).first();
  if (await newPullRequest.isVisible()) {
    await newPullRequest.click();
  } else {
    await page.getByRole('button', { name: 'New pull request', exact: true }).first().click();
  }

  await expect(page.getByRole('combobox', { name: 'Base', exact: true })).toBeVisible();
  await expect(page.getByRole('combobox', { name: 'Compare', exact: true })).toBeVisible();
}

async function selectComboboxOption(page, comboboxName, optionName) {
  const combobox = page.getByRole('combobox', { name: comboboxName, exact: true });
  const isNativeSelect = await combobox.evaluate((el) => el instanceof HTMLSelectElement);
  if (isNativeSelect) {
    await combobox.selectOption(optionName);
    return;
  }
  await combobox.click();
  await page.getByRole('option', { name: optionName, exact: true }).click();
}

async function clickCompareChangesIfPresent(page) {
  const compareChanges = page.getByRole('button', { name: 'Compare changes', exact: true });
  if (await compareChanges.isVisible()) {
    await compareChanges.click();
  }
}

test('REQ-6-2-4-SCN-1 contributor creates a Draft pull request from a valid comparison and sees its Draft status with merge disabled', async ({ page }) => {
  await signInAsContributor(page);
  await openNewPullRequestComparison(page);

  await selectComboboxOption(page, 'Base', 'main');
  await selectComboboxOption(page, 'Compare', 'feature-search');
  await clickCompareChangesIfPresent(page);

  await expect(
    page.getByText('src/search.ts', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();

  await page.getByRole('button', { name: 'Create draft pull request', exact: true }).click();

  const titleInput = page.getByLabel('Title', { exact: true });
  await expect(titleInput).toBeVisible();
  await titleInput.fill(DRAFT_TITLE);

  const draftSubmit = page.getByRole('button', { name: 'Create draft pull request', exact: true });
  if ((await draftSubmit.count()) > 0) {
    await draftSubmit.last().click();
  } else {
    await page.getByRole('button', { name: 'Create pull request', exact: true }).click();
  }

  await expect(page.getByRole('heading', { name: DRAFT_TITLE, exact: true })).toBeVisible();
  await expect(
    page.getByText('Draft', { exact: true }).filter({ visible: true }).first(),
  ).toBeVisible();
  await expect(page.getByRole('button', { name: 'Merge pull request', exact: true })).toBeDisabled();
});
