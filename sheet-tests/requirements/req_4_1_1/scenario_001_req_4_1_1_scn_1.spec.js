const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_4_1_1_q3_sales_basic_formulas.json

const WORKBOOK_NAME = 'Q3 Sales';

const SEEDED_CELLS = {
  A1: '2',
  B1: '3',
  C1: '5',
  C2: '10',
};

const SEEDED_FORMULAS = {
  C1: '=A1+B1',
  C2: '=C1*2',
};

const WORKFLOW_VALUES = {
  A2: 'East',
  B2: '1200',
  A3: 'North',
  B3: '800',
};

function formulaBar(page) {
  return page.getByLabel('Formula bar', { exact: true });
}

async function openWorkbook(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
  return grid;
}

async function expectGridCells(grid, values) {
  for (const [coord, text] of Object.entries(values)) {
    await expect(grid.getByRole('gridcell', { name: coord, exact: true })).toHaveText(text);
  }
}

async function expectSeededFormulaState(page, grid) {
  await expectGridCells(grid, SEEDED_CELLS);
  for (const [coord, formula] of Object.entries(SEEDED_FORMULAS)) {
    await grid.getByRole('gridcell', { name: coord, exact: true }).click();
    await expect(formulaBar(page)).toHaveValue(formula);
  }
}

async function enterCellThroughGrid(page, grid, coord, value) {
  await grid.getByRole('gridcell', { name: coord, exact: true }).dblclick();
  const editor = page.getByRole('textbox', { name: `Edit ${coord}`, exact: true });
  await expect(editor).toBeVisible();
  await editor.fill(value);
  await editor.press('Enter');
}

test('the seeded Q3 Sales formulas show calculated results in the grid and their original expressions in the formula bar', async ({ page }) => {
  const grid = await openWorkbook(page);
  await expectSeededFormulaState(page, grid);
});

test('entering East, 1200, North, and 800 through labelled grid editors leaves the seeded formulas intact and persists after refresh', async ({ page }) => {
  const grid = await openWorkbook(page);
  for (const [coord, value] of Object.entries(WORKFLOW_VALUES)) {
    await enterCellThroughGrid(page, grid, coord, value);
  }
  await expectGridCells(grid, WORKFLOW_VALUES);
  await expectSeededFormulaState(page, grid);
  await page.reload();
  const reloadedGrid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(reloadedGrid).toBeVisible();
  await expectGridCells(reloadedGrid, WORKFLOW_VALUES);
  await expectSeededFormulaState(page, reloadedGrid);
});
