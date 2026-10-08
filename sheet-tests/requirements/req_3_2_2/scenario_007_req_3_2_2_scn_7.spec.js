const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_3_2_2_q3_sales_two_workbooks.json

const WORKBOOK_NAME = 'Q3 Sales';
const SECOND_WORKBOOK_NAME = 'Q2 Sales';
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

function redoButton(page) {
  return page.getByRole('button', { name: 'Redo', exact: true });
}

async function openWorkbook(page, name) {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name, exact: true });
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

test('a new modification after an undo disables Redo and Ctrl+Y cannot restore the old branch', async ({ page, context }) => {
  const grid = await openWorkbook(page, WORKBOOK_NAME);
  await pasteIntoD1(page, context, grid);
  await expectCells(grid, PASTED_CELLS);

  await page.keyboard.press('Control+Z');
  await expectCells(grid, { D1: '', E1: '', D2: '', E2: '' });

  await editCell(page, grid, 'D1', 'New');
  await expect(cell(grid, 'D1')).toHaveText('New');
  await expect(redoButton(page)).toBeDisabled();

  await page.keyboard.press('Control+Y');
  await expect(cell(grid, 'D1')).toHaveText('New');
  await expect(cell(grid, 'E1')).toHaveText('');
  await expect(cell(grid, 'D2')).toHaveText('');
  await expect(cell(grid, 'E2')).toHaveText('');

  await page.keyboard.press('Control+Z');
  await expect(cell(grid, 'D1')).toHaveText('');
});

test('undo in another workbook does not modify the seeded workbook or its pasted range', async ({ page, context }) => {
  const grid = await openWorkbook(page, WORKBOOK_NAME);
  await pasteIntoD1(page, context, grid);
  await expectCells(grid, PASTED_CELLS);
  await expectCells(grid, SEEDED_CELLS);

  const secondGrid = await openWorkbook(page, SECOND_WORKBOOK_NAME);
  await expect(cell(secondGrid, 'A1')).toHaveText('Region');

  await editCell(page, secondGrid, 'A1', 'Updated');
  await page.keyboard.press('Control+Z');
  await expect(cell(secondGrid, 'A1')).toHaveText('Region');

  const reopenedGrid = await openWorkbook(page, WORKBOOK_NAME);
  await expectCells(reopenedGrid, PASTED_CELLS);
  await expectCells(reopenedGrid, SEEDED_CELLS);
});
