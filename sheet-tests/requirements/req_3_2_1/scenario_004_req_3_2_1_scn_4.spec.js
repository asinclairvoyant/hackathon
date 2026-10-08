const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_3_2_1_q3_sales_validation.json

const WORKBOOK_NAME = 'Q3 Sales';

const SOURCE_CELLS = {
  A1: 'Item',
  B1: 'Qty',
  A2: 'Pen',
  B2: '4',
};

const TARGET_COORDS = ['D1', 'E1', 'D2', 'E2'];

const REJECTION_MESSAGE = 'Please enter a number from 0 to 100';

function grid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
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

async function expectCellsEmpty(g, coords) {
  for (const coord of coords) {
    await expect(g.getByRole('gridcell', { name: coord, exact: true })).toHaveText('');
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

test('copying A1:B2 and pasting into the 0-to-100 validated D1:E2 range is rejected with the validation message and changes no cells', async ({ page }) => {
  await openWorkbook(page);
  const g = grid(page);
  await expectCells(g, SOURCE_CELLS);
  await dragSelect(page, g, 'A1', 'B2');
  await expectRangeSelected(g, ['A1', 'B1', 'A2', 'B2']);
  await page.keyboard.press('Control+C');
  await pasteAt(page, g, 'D1');
  await expect(page.getByText(REJECTION_MESSAGE)).toBeVisible();
  await expectCellsEmpty(g, TARGET_COORDS);
  await expectCells(g, SOURCE_CELLS);
});

test('after the rejected paste and a refresh, the seeded A1:B2 source and the empty D1:E2 target remain unchanged', async ({ page }) => {
  await openWorkbook(page);
  const g = grid(page);
  await dragSelect(page, g, 'A1', 'B2');
  await page.keyboard.press('Control+C');
  await pasteAt(page, g, 'D1');
  await expect(page.getByText(REJECTION_MESSAGE)).toBeVisible();
  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectCells(reloaded, SOURCE_CELLS);
  await expectCellsEmpty(reloaded, TARGET_COORDS);
});
