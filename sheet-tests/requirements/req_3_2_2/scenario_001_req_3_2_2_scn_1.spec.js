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

const PASTED_CELLS = {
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

test('the toolbar Undo button restores the grid from before the bulk paste and the toolbar Redo button reapplies the complete paste', async ({ page, context }) => {
  const grid = await openWorkbook(page);
  await expectCells(grid, SEEDED_CELLS);
  await expectCells(grid, { D1: '', E1: '', D2: '', E2: '' });

  await pasteIntoD1(page, context, grid);
  await expectCells(grid, PASTED_CELLS);
  await expectCells(grid, SEEDED_CELLS);

  await undoButton(page).click();
  await expectCells(grid, { D1: '', E1: '', D2: '', E2: '' });
  await expectCells(grid, SEEDED_CELLS);

  await redoButton(page).click();
  await expectCells(grid, PASTED_CELLS);
  await expectCells(grid, SEEDED_CELLS);
});

test('the state restored by the toolbar Undo and reapplied by the toolbar Redo persists after refreshing the page', async ({ page, context }) => {
  const grid = await openWorkbook(page);
  await pasteIntoD1(page, context, grid);
  await undoButton(page).click();
  await redoButton(page).click();
  await expectCells(grid, PASTED_CELLS);

  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  await expectCells(reloadedGrid, PASTED_CELLS);
  await expectCells(reloadedGrid, SEEDED_CELLS);
});
