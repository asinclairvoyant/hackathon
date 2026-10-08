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

function worksheetGrid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function cell(grid, coord) {
  return grid.getByRole('gridcell', { name: coord, exact: true });
}

function undoButton(page) {
  return page.getByRole('button', { name: 'Undo', exact: true });
}

function redoButton(page) {
  return page.getByRole('button', { name: 'Redo', exact: true });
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

async function expectCells(grid, values) {
  for (const [coord, text] of Object.entries(values)) {
    await expect(cell(grid, coord)).toHaveText(text);
  }
}

test('Ctrl+Z undoes an inserted row, restoring grid values and structure, and Ctrl+Y reapplies the row insertion', async ({ page, context }) => {
  const grid = await openWorkbook(page);
  await pasteIntoD1(page, context, grid);
  await expectCells(grid, ENTERED_VALUES);

  const rowTwo = grid.getByRole('rowheader', { name: '2', exact: true });
  await expect(rowTwo).toBeVisible();
  await rowTwo.click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Insert 1 row above', exact: true }).click();

  await expect(cell(grid, 'A2')).toHaveText('');
  await expect(cell(grid, 'D2')).toHaveText('');
  await expectCells(grid, { A1: 'Item', B1: 'Qty', D1: 'East', E1: '1200' });
  await expectCells(grid, { A3: 'Pen', B3: '4', D3: 'North', E3: '800' });

  await page.keyboard.press('Control+Z');
  await expectCells(grid, SEEDED_CELLS);
  await expectCells(grid, ENTERED_VALUES);
  await expect(cell(grid, 'A3')).toHaveText('');

  await page.keyboard.press('Control+Y');
  await expect(cell(grid, 'A2')).toHaveText('');
  await expect(cell(grid, 'D2')).toHaveText('');
  await expectCells(grid, { A3: 'Pen', B3: '4', D3: 'North', E3: '800' });

  await page.keyboard.press('Control+Z');
  await expectCells(grid, SEEDED_CELLS);
  await expectCells(grid, ENTERED_VALUES);

  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  await expectCells(reloadedGrid, SEEDED_CELLS);
  await expectCells(reloadedGrid, ENTERED_VALUES);
});

test('the toolbar Undo button restores the column structure before an insertion and the toolbar Redo button reapplies it', async ({ page, context }) => {
  const grid = await openWorkbook(page);
  await pasteIntoD1(page, context, grid);

  await grid.getByRole('columnheader', { name: 'B', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Insert 1 column left', exact: true }).click();

  await expectCells(grid, { A1: 'Item', C1: 'Qty', A2: 'Pen', C2: '4', E1: 'East', E2: 'North', F1: '1200', F2: '800' });
  await expect(cell(grid, 'B1')).toHaveText('');
  await expect(cell(grid, 'D1')).toHaveText('');

  await undoButton(page).click();
  await expectCells(grid, SEEDED_CELLS);
  await expectCells(grid, ENTERED_VALUES);
  await expect(cell(grid, 'C1')).toHaveText('');

  await redoButton(page).click();
  await expectCells(grid, { A1: 'Item', C1: 'Qty', A2: 'Pen', C2: '4', E1: 'East', E2: 'North', F1: '1200', F2: '800' });
  await expect(cell(grid, 'B1')).toHaveText('');
});
