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

test('deleting the target column B through its header menu removes only its data, preserves the rest of the grid, and persists after refresh', async ({ page }) => {
  await openQ3Sales(page);
  await expectSeededRows(page);

  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await grid.getByRole('columnheader', { name: 'B', exact: true }).click({ button: 'right' });
  await expect(page.getByRole('menuitem', { name: 'Insert 1 column left', exact: true })).toBeVisible();
  await expect(page.getByRole('menuitem', { name: 'Insert 1 column right', exact: true })).toBeVisible();
  await page.getByRole('menuitem', { name: 'Delete column', exact: true }).click();

  await expect(grid.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('Region');
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B1', exact: true })).toHaveText('');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('');
  await expect(grid.getByRole('gridcell', { name: 'B3', exact: true })).toHaveText('');

  await page.reload();
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await expect(grid.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('Region');
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('');
  await expect(grid.getByRole('gridcell', { name: 'B3', exact: true })).toHaveText('');
});
