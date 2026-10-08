const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_1_1_1_q3_sales.json

async function openCreationPage(page) {
  await page.goto('/');
  await page.getByRole('button', { name: 'New blank workbook', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Create', exact: true })).toBeVisible();
}

async function createBlankWorkbook(page) {
  await openCreationPage(page);
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('grid', { name: 'Worksheet grid' })).toBeVisible();
}

async function expectBlankSheet1State(page) {
  await expect(page.getByRole('grid', { name: 'Worksheet grid' })).toHaveAttribute('aria-multiselectable', 'true');
  await expect(page.getByRole('tab')).toHaveCount(1);
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveAttribute('aria-selected', 'true');
  const a1 = page.getByRole('gridcell', { name: 'A1', exact: true });
  await expect(a1).toHaveAttribute('aria-selected', 'true');
  await expect(a1).toHaveText('');
  await expect(page.getByRole('gridcell', { name: 'B1', exact: true })).toHaveAttribute('aria-selected', 'false');
}

test('creating a blank workbook opens the editor with only Sheet1 active and A1 selected', async ({ page }) => {
  await createBlankWorkbook(page);
  await expectBlankSheet1State(page);
});

test('refreshing the created workbook keeps Sheet1 active and A1 selected', async ({ page }) => {
  await createBlankWorkbook(page);
  await page.reload();
  await expectBlankSheet1State(page);
});

test('reopening the created workbook from the home page restores Sheet1 active and A1 selected', async ({ page }) => {
  await createBlankWorkbook(page);
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Q3 Sales' })).toBeVisible();
  await expect(page.getByRole('link')).toHaveCount(2);
  const createdEntry = page.getByRole('link').filter({ hasNotText: 'Q3 Sales' });
  await createdEntry.click();
  await expectBlankSheet1State(page);
});

test('a failed creation shows an error, stays retryable, and leaves no partial record on the home page', async ({ page }) => {
  await openCreationPage(page);
  await page.route('**/api/**', (route) => route.abort());
  await page.getByRole('button', { name: 'Create', exact: true }).click();
  await expect(page.getByRole('alert')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Create', exact: true })).toBeVisible();
  await page.unroute('**/api/**');
  await page.goto('/');
  await expect(page.getByRole('link', { name: 'Q3 Sales' })).toBeVisible();
  await expect(page.getByRole('link')).toHaveCount(1);
});
