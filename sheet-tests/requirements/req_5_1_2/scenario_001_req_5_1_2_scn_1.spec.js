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

async function applyRegionValueFilter(page, selectedValues) {
  await page.getByRole('button', { name: 'Filter Region', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Filter Region', exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByRole('button', { name: 'Clear selection', exact: true }).click();
  for (const value of selectedValues) {
    await dialog.getByRole('checkbox', { name: value, exact: true }).check();
  }
  await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
}

async function applyColumnCondition(page, column, condition, value) {
  await page.getByRole('button', { name: `Filter ${column}`, exact: true }).click();
  const dialog = page.getByRole('dialog', { name: `Filter ${column}`, exact: true });
  await expect(dialog).toBeVisible();
  await dialog.getByLabel('Condition', { exact: true }).click();
  await page.getByRole('option', { name: condition, exact: true }).click();
  if (value !== undefined) {
    await dialog.getByLabel('Value', { exact: true }).fill(value);
  }
  await dialog.getByRole('button', { name: 'Apply', exact: true }).click();
}

async function clearFilter(page) {
  await page.getByRole('button', { name: 'Data', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Clear filter', exact: true }).click();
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

test('filtering Region by selected values and Sales by a Greater than condition keeps only the AND-matching row and persists after refresh', async ({ page }) => {
  const grid = await openWorkbook(page);
  await enterWorkflowValues(page, grid);
  await createFilter(page);
  await expect(page.getByRole('button', { name: 'Filter Region', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter Sales', exact: true })).toBeVisible();
  await expect(page.getByRole('button', { name: 'Filter Status', exact: true })).toBeVisible();
  await applyRegionValueFilter(page, ['East', 'North']);
  await applyColumnCondition(page, 'Sales', 'Greater than', '1000');
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'B2', exact: true })).toHaveText('1200');
  await expect(grid.getByRole('gridcell', { name: 'C2', exact: true })).toHaveText('Open');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toBeHidden();
  await expect(grid.getByRole('gridcell', { name: 'A4', exact: true })).toBeHidden();
  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  await expect(reloadedGrid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(reloadedGrid.getByRole('gridcell', { name: 'A3', exact: true })).toBeHidden();
  await expect(reloadedGrid.getByRole('gridcell', { name: 'A4', exact: true })).toBeHidden();
});

test('clearing the filter after the combined Region and Sales filter restores all source rows in their original order and values', async ({ page }) => {
  const grid = await openWorkbook(page);
  await enterWorkflowValues(page, grid);
  await createFilter(page);
  await applyRegionValueFilter(page, ['East']);
  await applyColumnCondition(page, 'Sales', 'Greater than', '1000');
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toBeHidden();
  await expect(grid.getByRole('gridcell', { name: 'A4', exact: true })).toBeHidden();
  await clearFilter(page);
  await expectGridCells(grid, SEEDED_CELLS);
  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  await expectGridCells(reloadedGrid, SEEDED_CELLS);
});
