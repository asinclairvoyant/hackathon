const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_2_1_2_q3_sales_switch_surfaces.json

const WORKBOOK_NAME = 'Q3 Sales';

const SHEET1_CELLS = {
  A1: 'Region',
  B1: 'Sales',
  A2: 'East',
  B2: '1200',
  A3: 'North',
  B3: '800',
};

function worksheetGrid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function cell(grid, coordinate) {
  return grid.getByRole('gridcell', { name: coordinate, exact: true });
}

async function openQ3Sales(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const grid = worksheetGrid(page);
  await expect(grid).toBeVisible();
  return grid;
}

async function expectSheet1Grid(grid) {
  for (const [coordinate, text] of Object.entries(SHEET1_CELLS)) {
    await expect(cell(grid, coordinate)).toHaveText(text);
  }
}

async function openDataValidationDialog(page) {
  await page.getByRole('button', { name: 'Data', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Data validation', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Data validation', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

test('filter buttons and the validation entry point switch to the target worksheet and back', async ({ page }) => {
  const grid = await openQ3Sales(page);
  await expectSheet1Grid(grid);
  await expect(page.getByRole('button', { name: 'Filter Region', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter Sales', exact: true })).toBeVisible();
  await cell(grid, 'B2').click();
  const sheet1Dialog = await openDataValidationDialog(page);
  await expect(sheet1Dialog.getByRole('button', { name: 'Delete rule', exact: true })).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Filter Region', exact: true })).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter Sales', exact: true })).not.toBeVisible();
  const sheet2Grid = worksheetGrid(page);
  await expect(cell(sheet2Grid, 'A2')).toHaveText('');
  await cell(sheet2Grid, 'A1').click();
  const sheet2Dialog = await openDataValidationDialog(page);
  await expect(sheet2Dialog.getByRole('button', { name: 'Delete rule', exact: true })).not.toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  const backGrid = worksheetGrid(page);
  await expectSheet1Grid(backGrid);
  await expect(page.getByRole('button', { name: 'Filter Region', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter Sales', exact: true })).toBeVisible();
});

test('the worksheet-specific filter buttons remain persisted after refresh and reopen', async ({ page }) => {
  const grid = await openQ3Sales(page);
  await expectSheet1Grid(grid);
  await expect(page.getByRole('button', { name: 'Filter Region', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter Sales', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Filter Region', exact: true })).not.toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter Sales', exact: true })).not.toBeVisible();
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  await expectSheet1Grid(reloadedGrid);
  await expect(page.getByRole('button', { name: 'Filter Region', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter Sales', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Filter Region', exact: true })).not.toBeVisible();
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await expect(page.getByRole('button', { name: 'Filter Region', exact: true })).toBeVisible();
  await expectSheet1Grid(worksheetGrid(page));
});
