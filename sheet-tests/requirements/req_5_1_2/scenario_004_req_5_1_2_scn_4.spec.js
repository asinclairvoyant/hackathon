const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_5_1_2_q3_sales_filter.json

const WORKBOOK_NAME = 'Q3 Sales';

const SEEDED_CELLS = {
  A1: 'Region',
  B1: 'Sales',
  C1: 'Status',
  A2: 'East',
  B2: '1200',
  C2: 'Open',
  A3: 'North',
  B3: '800',
  C3: 'Closed',
  A4: 'South',
  B4: '700',
  C4: 'Open',
};

const WORKFLOW_VALUES = {
  A2: 'East',
  B2: '1200',
  A3: 'North',
  B3: '800',
};

function worksheetGrid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

async function openWorkbook(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const grid = worksheetGrid(page);
  await expect(grid).toBeVisible();
  return grid;
}

async function expectGridCells(grid, values) {
  for (const [coordinate, text] of Object.entries(values)) {
    await expect(grid.getByRole('gridcell', { name: coordinate, exact: true })).toHaveText(text);
  }
}

async function enterCellThroughGrid(page, grid, coordinate, value) {
  await grid.getByRole('gridcell', { name: coordinate, exact: true }).dblclick();
  const editor = page.getByRole('textbox', { name: `Edit ${coordinate}`, exact: true });
  await expect(editor).toBeVisible();
  await editor.fill(value);
  await editor.press('Enter');
}

async function enterWorkflowValues(page, grid) {
  for (const [coordinate, value] of Object.entries(WORKFLOW_VALUES)) {
    await enterCellThroughGrid(page, grid, coordinate, value);
  }
}

async function createFilter(page) {
  await page.getByRole('button', { name: 'Data', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Create filter', exact: true }).click();
}

test('opening Q3 Sales shows the seeded Region/Sales/Status range and the entered workflow values persist after refresh', async ({ page }) => {
  const grid = await openWorkbook(page);
  await expectGridCells(grid, SEEDED_CELLS);
  await enterWorkflowValues(page, grid);
  await expectGridCells(grid, SEEDED_CELLS);
  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  await expectGridCells(reloadedGrid, SEEDED_CELLS);
});

test('the value filter dialog lists distinct source values as checkboxes and applies the selected values, hiding only nonmatching rows', async ({ page }) => {
  const grid = await openWorkbook(page);
  await enterWorkflowValues(page, grid);
  await createFilter(page);
  await page.getByRole('button', { name: 'Filter Region', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Filter Region', exact: true });
  await expect(dialog).toBeVisible();
  for (const value of ['East', 'North', 'South']) {
    await expect(dialog.getByRole('checkbox', { name: value, exact: true })).toBeVisible();
  }
  await expect(dialog.getByRole('button', { name: 'Clear selection', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Apply', exact: true })).toBeVisible();
  await dialog.getByRole('button', { name: 'Clear selection', exact: true }).click();
  await dialog.getByRole('checkbox', { name: 'East', exact: true }).check();
  await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toBeHidden();
  await expect(grid.getByRole('gridcell', { name: 'A4', exact: true })).toBeHidden();
  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  await expect(reloadedGrid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(reloadedGrid.getByRole('gridcell', { name: 'A3', exact: true })).toBeHidden();
  await expect(reloadedGrid.getByRole('gridcell', { name: 'A4', exact: true })).toBeHidden();
});
