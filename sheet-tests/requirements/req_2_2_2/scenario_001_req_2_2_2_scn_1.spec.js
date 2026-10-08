const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_2_1_3_q3_sales_sheets.json

async function openQ3Sales(page) {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name: 'Q3 Sales', exact: true });
  await expect(workbookLink).toBeVisible();
  await workbookLink.click();
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
}

async function expectSeededRows(page) {
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('1200');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B3', exact: true })).toHaveText('800');
}

test('the column-header menu provides Insert 1 column left, Insert 1 column right, and Delete column commands', async ({ page }) => {
  await openQ3Sales(page);
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await grid.getByRole('columnheader', { name: 'B', exact: true }).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Insert 1 column left', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Insert 1 column right', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Delete column', exact: true })).toBeVisible();
});

test('inserting one column to the left of column B shifts the target and later columns right and persists after refresh', async ({ page }) => {
  await openQ3Sales(page);
  await expectSeededRows(page);

  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await grid.getByRole('columnheader', { name: 'B', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Insert 1 column left', exact: true }).click();

  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('');
  await expect(grid.getByRole('gridcell', { name: 'B3', exact: true })).toHaveText('');
  await expect(grid.getByRole('gridcell', { name: 'C2', exact: true })).toHaveText('1200');
  await expect(grid.getByRole('gridcell', { name: 'C3', exact: true })).toHaveText('800');

  await page.reload();
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toBeVisible();
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('');
  await expect(grid.getByRole('gridcell', { name: 'C2', exact: true })).toHaveText('1200');
  await expect(grid.getByRole('gridcell', { name: 'C3', exact: true })).toHaveText('800');
});
