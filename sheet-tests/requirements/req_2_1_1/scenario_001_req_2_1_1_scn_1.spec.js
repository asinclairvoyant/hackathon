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

async function addWorksheet(page) {
  await page.getByRole('button', { name: 'Add worksheet', exact: true }).click();
}

async function expectSheet1Rows(page) {
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('1200');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
  await expect(grid.getByRole('gridcell', { name: 'B3', exact: true })).toHaveText('800');
}

test('clicking the Add worksheet button creates a new tab named with the first unused SheetN and makes it active', async ({ page }) => {
  await openQ3Sales(page);
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toBeVisible();
  await addWorksheet(page);
  const sheet3Tab = page.getByRole('tab', { name: 'Sheet3', exact: true });
  await expect(sheet3Tab).toBeVisible();
  await expect(sheet3Tab).toHaveAttribute('aria-selected', 'true');
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toBeVisible();
});

test('the new worksheet is blank with A1 visible, and existing worksheets keep their data', async ({ page }) => {
  await openQ3Sales(page);
  await expectSheet1Rows(page);
  await addWorksheet(page);
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  const cellA1 = grid.getByRole('gridcell', { name: 'A1', exact: true });
  await expect(cellA1).toBeVisible();
  await expect(cellA1).toHaveText('');
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('');
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await expectSheet1Rows(page);
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  const sheet2Grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(sheet2Grid.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('');
});

test('the new worksheet tab still exists after refreshing the editor page', async ({ page }) => {
  await openQ3Sales(page);
  await addWorksheet(page);
  await expect(page.getByRole('tab', { name: 'Sheet3', exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Sheet3', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toBeVisible();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toBeVisible();
});
