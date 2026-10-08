const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_3_1_2_q3_sales_paste.json

const WORKBOOK_NAME = 'Q3 Sales';

const SOURCE_CELLS = {
  A1: 'Item',
  B1: 'Qty',
  A2: 'Pen',
  B2: '4',
};

const TARGET_CELLS = {
  D1: 'Item',
  E1: 'Qty',
  D2: 'Pen',
  E2: '4',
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


async function expectOutsideRangesEmpty(g) {
  for (const coord of ['C1', 'C2', 'F1', 'F2', 'D3', 'E3']) {
    await expect(g.getByRole('gridcell', { name: coord, exact: true })).toHaveText('');
  }
}

async function pasteAt(page, g, coord) {
  await g.getByRole('gridcell', { name: coord, exact: true }).click();
  await page.keyboard.press('Control+V');
}

test('copying the dragged A1:B2 selection with Ctrl+C and pasting into D1 with Ctrl+V fills the D1:E2 rectangle while the source range stays unchanged', async ({ page }) => {
  await openWorkbook(page);
  const g = grid(page);
  await expectCells(g, SOURCE_CELLS);
  await dragSelect(page, g, 'A1', 'B2');
  await expectRangeSelected(g, ['A1', 'B1', 'A2', 'B2']);
  await page.keyboard.press('Control+C');
  await pasteAt(page, g, 'D1');
  await expectCells(g, TARGET_CELLS);
  await expectCells(g, SOURCE_CELLS);
  await expectOutsideRangesEmpty(g);
  await g.getByRole('gridcell', { name: 'D1', exact: true }).click();
  await expect(formulaBar(page)).toHaveValue('Item');
});

test('the copy-pasted D1:E2 rectangle and the unchanged A1:B2 source range persist after refreshing the page', async ({ page }) => {
  await openWorkbook(page);
  const g = grid(page);
  await dragSelect(page, g, 'A1', 'B2');
  await page.keyboard.press('Control+C');
  await pasteAt(page, g, 'D1');
  await expectCells(g, TARGET_CELLS);
  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectCells(reloaded, TARGET_CELLS);
  await expectCells(reloaded, SOURCE_CELLS);
});
