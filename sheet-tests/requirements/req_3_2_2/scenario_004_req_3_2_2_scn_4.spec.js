const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_3_1_2_q3_sales_paste.json

const WORKBOOK_NAME = 'Q3 Sales';
const CLIPBOARD_TEXT = 'East\t1200\nNorth\t800';

const SEEDED_CELLS = {
  A1: 'Item',
  B1: 'Qty',
  A2: 'Pen',
  B2: '4',
};

const ENTERED_VALUES = {
  D1: 'East',
  E1: '1200',
  D2: 'North',
  E2: '800',
};

const MOVED_VALUES = {
  A1: 'East',
  B1: '1200',
  A2: 'North',
  B2: '800',
};

function worksheetGrid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function cell(grid, coord) {
  return grid.getByRole('gridcell', { name: coord, exact: true });
}

async function openWorkbook(page) {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name: WORKBOOK_NAME, exact: true });
  await expect(workbookLink).toBeVisible();
  await workbookLink.click();
  const grid = worksheetGrid(page);
  await expect(grid).toBeVisible();
  return grid;
}

async function seedClipboard(page, context) {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await page.evaluate(async (text) => {
    await navigator.clipboard.writeText(text);
  }, CLIPBOARD_TEXT);
}

async function pasteIntoD1(page, context, grid) {
  await seedClipboard(page, context);
  await cell(grid, 'D1').click();
  await page.keyboard.press('Control+V');
}

async function dragSelect(page, grid, startCoord, endCoord) {
  const startCell = cell(grid, startCoord);
  const endCell = cell(grid, endCoord);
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

async function expectCells(grid, values) {
  for (const [coord, text] of Object.entries(values)) {
    await expect(cell(grid, coord)).toHaveText(text);
  }
}

test('undo restores both source and target of a cut-and-paste range move and redo reapplies the complete move', async ({ page, context }) => {
  const grid = await openWorkbook(page);
  await pasteIntoD1(page, context, grid);
  await expectCells(grid, ENTERED_VALUES);

  await dragSelect(page, grid, 'D1', 'E2');
  await page.keyboard.press('Control+X');
  await cell(grid, 'A1').click();
  await page.keyboard.press('Control+V');

  await expectCells(grid, MOVED_VALUES);
  await expectCells(grid, { D1: '', E1: '', D2: '', E2: '' });

  await page.keyboard.press('Control+Z');
  await expectCells(grid, SEEDED_CELLS);
  await expectCells(grid, ENTERED_VALUES);

  await page.keyboard.press('Control+Y');
  await expectCells(grid, MOVED_VALUES);
  await expectCells(grid, { D1: '', E1: '', D2: '', E2: '' });

  await page.keyboard.press('Control+Z');
  await expectCells(grid, SEEDED_CELLS);
  await expectCells(grid, ENTERED_VALUES);
});

test('the state restored by undoing the range move persists after refreshing the page', async ({ page, context }) => {
  const grid = await openWorkbook(page);
  await pasteIntoD1(page, context, grid);
  await dragSelect(page, grid, 'D1', 'E2');
  await page.keyboard.press('Control+X');
  await cell(grid, 'A1').click();
  await page.keyboard.press('Control+V');
  await page.keyboard.press('Control+Z');
  await expectCells(grid, SEEDED_CELLS);
  await expectCells(grid, ENTERED_VALUES);

  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  await expectCells(reloadedGrid, SEEDED_CELLS);
  await expectCells(reloadedGrid, ENTERED_VALUES);
});
