const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_3_1_2_q3_sales_paste.json

const WORKBOOK_NAME = 'Q3 Sales';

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

function formulaBar(page) {
  return page.getByLabel('Formula bar', { exact: true });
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

async function editCell(page, grid, coord, value) {
  await cell(grid, coord).dblclick();
  const editor = page.getByRole('textbox', { name: `Edit ${coord}`, exact: true });
  await expect(editor).toBeVisible();
  await editor.fill(value);
  await editor.press('Enter');
  await expect(cell(grid, coord)).toHaveText(value);
}

async function expectCells(grid, values) {
  for (const [coord, text] of Object.entries(values)) {
    await expect(cell(grid, coord)).toHaveText(text);
  }
}

test('consecutive undo operations restore the four grid-edited cells in reverse order and redo reapplies them in order', async ({ page }) => {
  const grid = await openWorkbook(page);
  for (const coord of ['D1', 'E1', 'D2', 'E2']) {
    await editCell(page, grid, coord, ENTERED_VALUES[coord]);
  }
  await expectCells(grid, ENTERED_VALUES);
  await expectCells(grid, SEEDED_CELLS);

  await page.keyboard.press('Control+Z');
  await expect(cell(grid, 'E2')).toHaveText('');
  await expectCells(grid, { D1: 'East', E1: '1200', D2: 'North' });

  await page.keyboard.press('Control+Z');
  await expect(cell(grid, 'D2')).toHaveText('');
  await expectCells(grid, { D1: 'East', E1: '1200' });

  await page.keyboard.press('Control+Z');
  await expect(cell(grid, 'E1')).toHaveText('');
  await expect(cell(grid, 'D1')).toHaveText('East');

  await page.keyboard.press('Control+Z');
  await expectCells(grid, { D1: '', E1: '', D2: '', E2: '' });
  await expectCells(grid, SEEDED_CELLS);

  await page.keyboard.press('Control+Y');
  await expect(cell(grid, 'D1')).toHaveText('East');

  await page.keyboard.press('Control+Y');
  await expect(cell(grid, 'E1')).toHaveText('1200');

  await page.keyboard.press('Control+Y');
  await expect(cell(grid, 'D2')).toHaveText('North');

  await page.keyboard.press('Control+Y');
  await expectCells(grid, ENTERED_VALUES);
  await expectCells(grid, SEEDED_CELLS);

  await cell(grid, 'D1').click();
  await expect(formulaBar(page)).toHaveValue('East');
});

test('the undone grid state from before the cell edits persists after refreshing the page', async ({ page }) => {
  const grid = await openWorkbook(page);
  for (const coord of ['D1', 'E1', 'D2', 'E2']) {
    await editCell(page, grid, coord, ENTERED_VALUES[coord]);
  }
  for (let step = 0; step < 4; step += 1) {
    await page.keyboard.press('Control+Z');
  }
  await expectCells(grid, { D1: '', E1: '', D2: '', E2: '' });

  await page.reload();
  const reloadedGrid = worksheetGrid(page);
  await expect(reloadedGrid).toBeVisible();
  await expectCells(reloadedGrid, { D1: '', E1: '', D2: '', E2: '' });
  await expectCells(reloadedGrid, SEEDED_CELLS);
});
