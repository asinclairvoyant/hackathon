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

test('refreshing the editor page directly restores the last active tab and the confirmed selected cell of each worksheet', async ({ page }) => {
  const grid = await openQ3Sales(page);
  await expect(page.getByRole('tab', { name: 'Sheet1', exact: true })).toHaveAttribute('aria-selected', 'true');
  await cell(grid, 'B2').click();
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  await cell(worksheetGrid(page), 'A2').click();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveAttribute('aria-selected', 'true');
  await page.reload();
  await expect(page.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveAttribute('aria-selected', 'true');
  const sheet2Grid = worksheetGrid(page);
  await expect(cell(sheet2Grid, 'A2')).toHaveAttribute('aria-selected', 'true');
  await expect(cell(sheet2Grid, 'A1')).toHaveAttribute('aria-selected', 'false');
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  const sheet1Grid = worksheetGrid(page);
  await expectSheet1Grid(sheet1Grid);
  await expect(cell(sheet1Grid, 'B2')).toHaveAttribute('aria-selected', 'true');
  await expect(cell(sheet1Grid, 'A1')).toHaveAttribute('aria-selected', 'false');
  await expect(formulaBar(page)).toHaveValue('1200');
});

test('opening the saved editor entry in a new browser session restores the last active tab and each worksheet selected cell', async ({ page, browser }) => {
  const grid = await openQ3Sales(page);
  await cell(grid, 'B2').click();
  await page.getByRole('tab', { name: 'Sheet2', exact: true }).click();
  await cell(worksheetGrid(page), 'A2').click();
  const editorUrl = page.url();
  const context = await browser.newContext();
  const freshPage = await context.newPage();
  await freshPage.goto(editorUrl);
  await expect(freshPage.getByRole('tab', { name: 'Sheet2', exact: true })).toHaveAttribute('aria-selected', 'true');
  const freshGrid = worksheetGrid(freshPage);
  await expect(cell(freshGrid, 'A2')).toHaveAttribute('aria-selected', 'true');
  await expect(cell(freshGrid, 'A1')).toHaveAttribute('aria-selected', 'false');
  await freshPage.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  const freshSheet1Grid = worksheetGrid(freshPage);
  await expectSheet1Grid(freshSheet1Grid);
  await expect(cell(freshSheet1Grid, 'B2')).toHaveAttribute('aria-selected', 'true');
  await expect(formulaBar(freshPage)).toHaveValue('1200');
  await context.close();
});
