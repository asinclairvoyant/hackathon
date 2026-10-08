const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_4_1_1_q3_sales_basic_formulas.json

const WORKBOOK_NAME = 'Q3 Sales';

const SEEDED_CELLS = {
  A1: '2',
  B1: '3',
  C1: '5',
  C2: '10',
};

function grid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function formulaBar(page) {
  return page.getByLabel('Formula bar', { exact: true });
}

async function openWorkbook(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  await expect(grid(page)).toBeVisible();
}

async function expectGridCells(g, values) {
  for (const [coord, text] of Object.entries(values)) {
    await expect(g.getByRole('gridcell', { name: coord, exact: true })).toHaveText(text);
  }
}

async function copyFormulaLeftOfColumnA(page, g) {
  await g.getByRole('gridcell', { name: 'C1', exact: true }).click();
  await page.keyboard.press('Control+C');
  await g.getByRole('gridcell', { name: 'A1', exact: true }).click();
  await page.keyboard.press('Control+V');
}

async function expectOutOfBoundsError(page, g) {
  await expect(g.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('#REF!');
  await g.getByRole('gridcell', { name: 'A1', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('=#REF!');
}

test('copying =A1+B1 from C1 to A1 moves both relative references outside the worksheet bounds, so the target formula bar displays =#REF! and the grid displays #REF!', async ({ page }) => {
  await openWorkbook(page);
  const g = grid(page);
  await expectGridCells(g, SEEDED_CELLS);

  await copyFormulaLeftOfColumnA(page, g);

  await expectOutOfBoundsError(page, g);
  await expectGridCells(g, { B1: '3', C1: '#REF!', C2: '#REF!' });
  await g.getByRole('gridcell', { name: 'C1', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('=A1+B1');
});

test('the out-of-bounds target error and the unchanged source formula persist after refreshing the page', async ({ page }) => {
  await openWorkbook(page);
  const g = grid(page);
  await copyFormulaLeftOfColumnA(page, g);
  await expectOutOfBoundsError(page, g);

  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectOutOfBoundsError(page, reloaded);
  await expectGridCells(reloaded, { B1: '3', C1: '#REF!', C2: '#REF!' });
  await reloaded.getByRole('gridcell', { name: 'C1', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('=A1+B1');
});
