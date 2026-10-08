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

const SUM_BY_STATUS_RESULTS = {
  A1: 'Region',
  B1: 'Open',
  C1: 'Closed',
  D1: 'Grand Total',
  A2: 'East',
  B2: '1200',
  D2: '1200',
  A3: 'North',
  C3: '800',
  D3: '800',
  A4: 'South',
  B4: '700',
  D4: '700',
  A5: 'Grand Total',
  B5: '1900',
  C5: '800',
  D5: '2700',
};

function worksheetGrid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function cell(grid, coordinate) {
  return grid.getByRole('gridcell', { name: coordinate, exact: true });
}

async function expectGridCells(grid, values) {
  for (const [coordinate, text] of Object.entries(values)) {
    await expect(cell(grid, coordinate)).toHaveText(text);
  }
}

async function openWorkbook(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const grid = worksheetGrid(page);
  await expect(grid).toBeVisible();
  return grid;
}

async function dragSelect(page, grid, startCoordinate, endCoordinate) {
  const startCell = cell(grid, startCoordinate);
  const endCell = cell(grid, endCoordinate);
  await expect(startCell).toBeVisible();
  await expect(endCell).toBeVisible();
  const startBox = await startCell.boundingBox();
  const endBox = await endCell.boundingBox();
  expect(startBox).not.toBeNull();
  expect(endBox).not.toBeNull();
  await page.mouse.move(startBox.x + startBox.width / 2, startBox.y + startBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(endBox.x + endBox.width / 2, endBox.y + endBox.height / 2, { steps: 8 });
  await page.mouse.up();
}

function pivotEditor(page) {
  return page.getByRole('region', { name: 'Pivot table editor', exact: true });
}

async function openCreatePivotDialog(page) {
  await page.getByRole('button', { name: 'Data', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Create pivot table', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Create pivot table', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function createPivotWorksheet(page) {
  const dialog = await openCreatePivotDialog(page);
  await expect(dialog.getByText(/Source range:\s*A1:C6/)).toBeVisible();
  const newWorksheetRadio = dialog.getByRole('radio', { name: 'New worksheet', exact: true });
  await expect(newWorksheetRadio).toBeVisible();
  await newWorksheetRadio.click();
  await dialog.getByRole('button', { name: 'Create', exact: true }).click();
  const pivotTab = page.getByRole('tab', { name: 'Pivot1', exact: true });
  await expect(pivotTab).toBeVisible();
  await expect(pivotTab).toHaveAttribute('aria-selected', 'true');
}

async function selectComboOption(page, editor, label, optionName) {
  const combo = editor.getByLabel(label, { exact: true });
  await expect(combo).toBeVisible();
  await combo.click();
  const option = page.getByRole('option', { name: optionName, exact: true });
  await expect(option).toBeVisible();
  await option.click();
}

async function configurePivot(page, { rows, columns, values, summarizeBy }) {
  const editor = pivotEditor(page);
  await expect(editor).toBeVisible();
  await selectComboOption(page, editor, 'Rows', rows);
  if (columns) {
    await selectComboOption(page, editor, 'Columns', columns);
  }
  await selectComboOption(page, editor, 'Values', values);
  await selectComboOption(page, editor, 'Summarize by', summarizeBy);
  await editor.getByRole('button', { name: 'Apply', exact: true }).click();
}

test('a pivot table with Region rows and Status columns arranges columns and rows in first-appearance order with a Grand Total column and row', async ({ page }) => {
  const grid = await openWorkbook(page);
  await expectGridCells(grid, SEEDED_CELLS);
  await dragSelect(page, grid, 'A1', 'C6');
  await createPivotWorksheet(page);
  await configurePivot(page, {
    rows: 'Region',
    columns: 'Status',
    values: 'Sales',
    summarizeBy: 'SUM',
  });
  await expectGridCells(worksheetGrid(page), SUM_BY_STATUS_RESULTS);

  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  await expectGridCells(worksheetGrid(page), SEEDED_CELLS);
});

test('the two-field pivot layout, summarization method, and results persist after refreshing the page', async ({ page }) => {
  const grid = await openWorkbook(page);
  await dragSelect(page, grid, 'A1', 'C6');
  await createPivotWorksheet(page);
  await configurePivot(page, {
    rows: 'Region',
    columns: 'Status',
    values: 'Sales',
    summarizeBy: 'SUM',
  });
  await expectGridCells(worksheetGrid(page), SUM_BY_STATUS_RESULTS);

  await page.reload();
  await expect(page.getByRole('tab', { name: 'Pivot1', exact: true })).toBeVisible();
  await page.getByRole('tab', { name: 'Pivot1', exact: true }).click();
  await expectGridCells(worksheetGrid(page), SUM_BY_STATUS_RESULTS);
});
