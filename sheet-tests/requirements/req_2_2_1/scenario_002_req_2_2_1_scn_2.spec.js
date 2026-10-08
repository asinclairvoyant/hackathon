const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_2_1_3_q3_sales_sheets.json

async function openQ3Sales(page) {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name: 'Q3 Sales', exact: true });
  await expect(workbookLink).toBeVisible();
  await workbookLink.click();
}

async function expectSeededEditorState(page) {
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toBeVisible();
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('1200');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B3', exact: true })).toHaveText('800');
}

test('inserting a row below the target row shifts subsequent records down and persists after refresh', async ({ page }) => {
  await openQ3Sales(page);
  await expectSeededEditorState(page);

  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  const targetRow = grid.getByRole('rowheader', { name: '2', exact: true });
  await expect(targetRow).toBeVisible();
  await targetRow.click({ button: 'right' });

  await page.getByRole('menuitem', { name: 'Insert 1 row below', exact: true }).click();

  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('1200');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('');
  await expect(grid.getByRole('gridcell', { name: 'A4', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B4', exact: true })).toHaveText('800');

  await page.reload();
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toBeVisible();
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('1200');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('');
  await expect(grid.getByRole('gridcell', { name: 'A4', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B4', exact: true })).toHaveText('800');
});
