const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_4_1_1_q3_sales_basic_formulas.json

const WORKBOOK_NAME = 'Q3 Sales';

const SEEDED_CELLS = {
  A1: '2',
  B1: '3',
  C1: '5',
  C2: '10',
};

const WORKFLOW_VALUES = {
  A2: 'East',
  B2: '1200',
  A3: 'North',
  B3: '800',
};

const FORMULAS = {
  D1: { formula: '=B1-A1', result: '1' },
  D2: { formula: '=(A1+B1)*2', result: '10' },
  E1: { formula: '=B1/3', result: '1' },
  E2: { formula: '=10/4', result: '2.5' },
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

async function expectGridCell(grid, coord, text) {
  await expect(grid.getByRole('gridcell', { name: coord, exact: true })).toHaveText(text);
}

async function expectGridCells(grid, values) {
  for (const [coord, text] of Object.entries(values)) {
    await expectGridCell(grid, coord, text);
  }
}

async function enterFormulaThroughBar(page, grid, coord, formula) {
  await grid.getByRole('gridcell', { name: coord, exact: true }).click();
  await formulaBar(page).fill(formula);
  await formulaBar(page).press('Enter');
}

async function enterCellThroughGrid(page, grid, coord, value) {
  await grid.getByRole('gridcell', { name: coord, exact: true }).dblclick();
  const editor = page.getByRole('textbox', { name: `Edit ${coord}`, exact: true });
  await expect(editor).toBeVisible();
  await editor.fill(value);
  await editor.press('Enter');
}

test('formulas with subtraction, division, and parentheses calculate results and the formula bar keeps the original expressions', async ({ page }) => {
  const grid = await openWorkbook(page);
  await expectGridCells(grid, SEEDED_CELLS);
  for (const [coord, entry] of Object.entries(FORMULAS)) {
    await enterFormulaThroughBar(page, grid, coord, entry.formula);
  }
  for (const [coord, entry] of Object.entries(FORMULAS)) {
    await expectGridCell(grid, coord, entry.result);
    await grid.getByRole('gridcell', { name: coord, exact: true }).click();
    await expect(formulaBar(page)).toHaveValue(entry.formula);
  }
});

test('subtraction, division, and parenthesized formulas persist after refresh alongside the entered workflow values', async ({ page }) => {
  const grid = await openWorkbook(page);
  for (const [coord, entry] of Object.entries(FORMULAS)) {
    await enterFormulaThroughBar(page, grid, coord, entry.formula);
  }
  for (const [coord, value] of Object.entries(WORKFLOW_VALUES)) {
    await enterCellThroughGrid(page, grid, coord, value);
  }
  await page.reload();
  const reloadedGrid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(reloadedGrid).toBeVisible();
  await expectGridCells(reloadedGrid, WORKFLOW_VALUES);
  await expectGridCells(reloadedGrid, SEEDED_CELLS);
  for (const [coord, entry] of Object.entries(FORMULAS)) {
    await expectGridCell(reloadedGrid, coord, entry.result);
    await reloadedGrid.getByRole('gridcell', { name: coord, exact: true }).click();
    await expect(formulaBar(page)).toHaveValue(entry.formula);
  }
});
