const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_2_1_3_q3_sales_sheets.json

const WORKBOOK_NAME = 'Q3 Sales';

const SHEET1_CELLS = {
  A1: 'Region',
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

function formulaBar(page) {
  return page.getByLabel('Formula bar', { exact: true });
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

test('switching away and back leaves the source worksheet unmodified and restores its confirmed selected cell', async ({ page }) => {
  const grid = await openQ3Sales(page);
  await cell(grid, 'B3').click();
  await expect(cell(grid, 'B3')).toHaveAttribute('aria-selected', 'true');
  await expect(formulaBar(page)).toHaveValue('800');
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  await expect(cell(worksheetGrid(page), 'A1')).toHaveAttribute('aria-selected', 'true');
  await expect(formulaBar(page)).toHaveValue('');
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  const sheet1Grid = worksheetGrid(page);
  await expectSheet1Grid(sheet1Grid);
  await expect(cell(sheet1Grid, 'B3')).toHaveAttribute('aria-selected', 'true');
  await expect(formulaBar(page)).toHaveValue('800');
});

test('reopening the workbook from the home page keeps the source worksheet state and its confirmed selected cell', async ({ page }) => {
  const grid = await openQ3Sales(page);
  await cell(grid, 'A3').click();
  await expect(formulaBar(page)).toHaveValue('North');
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  await expect(cell(worksheetGrid(page), 'A1')).toHaveAttribute('aria-selected', 'true');
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const reopenedGrid = worksheetGrid(page);
  await expect(reopenedGrid).toBeVisible();
  await expectSheet1Grid(reopenedGrid);
  await expect(cell(reopenedGrid, 'A3')).toHaveAttribute('aria-selected', 'true');
  await expect(formulaBar(page)).toHaveValue('North');
});
