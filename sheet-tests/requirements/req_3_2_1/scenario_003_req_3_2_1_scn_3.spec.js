const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_3_2_1_q3_sales_formula.json

const WORKBOOK_NAME = 'Q3 Sales';

const SOURCE_CELLS = {
  A1: 'Item',
  B1: 'Qty',
  A2: 'Pen',
  B2: '4',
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

async function expectCells(g, values) {
  for (const [coord, text] of Object.entries(values)) {
    await expect(g.getByRole('gridcell', { name: coord, exact: true })).toHaveText(text);
  }
}

async function dragSelect(page, g, from, to) {
  const fromBox = await g.getByRole('gridcell', { name: from, exact: true }).boundingBox();
  const toBox = await g.getByRole('gridcell', { name: to, exact: true }).boundingBox();
  await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 8 });
  await page.mouse.up();
}

async function expectRangeSelected(g, coords) {
  for (const coord of coords) {
    await expect(g.getByRole('gridcell', { name: coord, exact: true })).toHaveAttribute('aria-selected', 'true');
  }
}

async function pasteAt(page, g, coord) {
  await g.getByRole('gridcell', { name: coord, exact: true }).click();
  await page.keyboard.press('Control+V');
}

test('copying the formula range C1:C2 into D1 preserves absolute references, adjusts relative references, and shows the adjusted formulas in the formula bar', async ({ page }) => {
  await openWorkbook(page);
  const g = grid(page);
  await expectCells(g, SOURCE_CELLS);
  await dragSelect(page, g, 'C1', 'C2');
  await expectRangeSelected(g, ['C1', 'C2']);
  await page.keyboard.press('Control+C');
  await pasteAt(page, g, 'D1');
  await expectCells(g, { C1: '8', C2: '4' });
  await expectCells(g, { D1: '8', D2: '4', E1: '', E2: '', F1: '12' });
  await expectCells(g, SOURCE_CELLS);
  await g.getByRole('gridcell', { name: 'D1', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('=$B$2*2');
  await g.getByRole('gridcell', { name: 'D2', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('=C2');
});

test('the adjusted formulas, their calculated results, and the dependent formula persist after refreshing the page', async ({ page }) => {
  await openWorkbook(page);
  const g = grid(page);
  await dragSelect(page, g, 'C1', 'C2');
  await page.keyboard.press('Control+C');
  await pasteAt(page, g, 'D1');
  await expectCells(g, { D1: '8', D2: '4', F1: '12' });
  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectCells(reloaded, { D1: '8', D2: '4', E1: '', E2: '', F1: '12' });
  await expectCells(reloaded, SOURCE_CELLS);
  await reloaded.getByRole('gridcell', { name: 'D1', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('=$B$2*2');
  await reloaded.getByRole('gridcell', { name: 'D2', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('=C2');
});
