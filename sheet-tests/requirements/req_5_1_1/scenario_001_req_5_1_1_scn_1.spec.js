const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_5_1_2_q3_sales_filter.json

const WORKBOOK_NAME = 'Q3 Sales';

const SEEDED_CELLS = {
  A1: 'Region',
  B1: 'Sales',
  C1: 'Status',
  A2: 'East',
  B2: '1200',
  C2: 'Open',
  A3: 'North',
  B3: '800',
  C3: 'Closed',
  A4: 'South',
  B4: '700',
  C4: 'Open',
};

function grid(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true });
}

function cell(g, coord) {
  return g.getByRole('gridcell', { name: coord, exact: true });
}

async function openWorkbook(page) {
  await page.goto('/');
  await page.getByRole('link', { name: WORKBOOK_NAME, exact: true }).click();
  const g = grid(page);
  await expect(g).toBeVisible();
  return g;
}

async function expectSeededCells(g) {
  for (const [coord, value] of Object.entries(SEEDED_CELLS)) {
    await expect(cell(g, coord)).toHaveText(value);
  }
}

async function expectRow(g, row, region, sales, status) {
  await expect(cell(g, `A${row}`)).toHaveText(region);
  await expect(cell(g, `B${row}`)).toHaveText(sales);
  await expect(cell(g, `C${row}`)).toHaveText(status);
}

async function dragSelect(page, g, from, to) {
  const fromBox = await cell(g, from).boundingBox();
  const toBox = await cell(g, to).boundingBox();
  expect(fromBox).not.toBeNull();
  expect(toBox).not.toBeNull();
  await page.mouse.move(fromBox.x + fromBox.width / 2, fromBox.y + fromBox.height / 2);
  await page.mouse.down();
  await page.mouse.move(toBox.x + toBox.width / 2, toBox.y + toBox.height / 2, { steps: 8 });
  await page.mouse.up();
}

async function openSortRangeDialog(page) {
  await page.getByRole('button', { name: 'Data', exact: true }).click();
  await page.getByRole('menuitem', { name: 'Sort range', exact: true }).click();
  const dialog = page.getByRole('dialog', { name: 'Sort range', exact: true });
  await expect(dialog).toBeVisible();
  return dialog;
}

async function chooseSortBy(page, column) {
  await page.getByRole('combobox', { name: 'Sort by', exact: true }).click();
  await page.getByRole('option', { name: column, exact: true }).click();
}

async function chooseOrder(page, order) {
  await page.getByRole('combobox', { name: 'Order', exact: true }).click();
  await page.getByRole('option', { name: order, exact: true }).click();
}

async function sortRange(page, g, { from, to, column, order, headerRow }) {
  await dragSelect(page, g, from, to);
  const dialog = await openSortRangeDialog(page);
  const headerCheckbox = dialog.getByRole('checkbox', { name: 'Data has header row', exact: true });
  if (headerRow) {
    await headerCheckbox.check();
  } else {
    await headerCheckbox.uncheck();
  }
  await chooseSortBy(page, column);
  await chooseOrder(page, order);
  await dialog.getByRole('button', { name: 'Sort', exact: true }).click();
}

test('the Sort range dialog exposes header-text Sort by options and Ascending/Descending Order options, and sorting Sales ascending reorders records by row', async ({ page }) => {
  const g = await openWorkbook(page);
  await expectSeededCells(g);
  await dragSelect(page, g, 'A1', 'C4');
  const dialog = await openSortRangeDialog(page);
  await expect(dialog.getByRole('combobox', { name: 'Sort by', exact: true })).toBeVisible();
  await expect(dialog.getByRole('combobox', { name: 'Order', exact: true })).toBeVisible();
  await expect(dialog.getByRole('checkbox', { name: 'Data has header row', exact: true })).toBeVisible();
  await expect(dialog.getByRole('button', { name: 'Sort', exact: true })).toBeVisible();
  await page.getByRole('combobox', { name: 'Sort by', exact: true }).click();
  await expect(page.getByRole('option', { name: 'Region', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Sales', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Status', exact: true })).toBeVisible();
  await page.getByRole('option', { name: 'Sales', exact: true }).click();
  await page.getByRole('combobox', { name: 'Order', exact: true }).click();
  await expect(page.getByRole('option', { name: 'Ascending', exact: true })).toBeVisible();
  await expect(page.getByRole('option', { name: 'Descending', exact: true })).toBeVisible();
  await page.getByRole('option', { name: 'Ascending', exact: true }).click();
  await dialog.getByRole('checkbox', { name: 'Data has header row', exact: true }).check();
  await dialog.getByRole('button', { name: 'Sort', exact: true }).click();
  await expectRow(g, 1, 'Region', 'Sales', 'Status');
  await expectRow(g, 2, 'South', '700', 'Open');
  await expectRow(g, 3, 'North', '800', 'Closed');
  await expectRow(g, 4, 'East', '1200', 'Open');
});

test('the Sales-ascending sort result and header row persist after refresh', async ({ page }) => {
  const g = await openWorkbook(page);
  await expectSeededCells(g);
  await sortRange(page, g, { from: 'A1', to: 'C4', column: 'Sales', order: 'Ascending', headerRow: true });
  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectRow(reloaded, 1, 'Region', 'Sales', 'Status');
  await expectRow(reloaded, 2, 'South', '700', 'Open');
  await expectRow(reloaded, 3, 'North', '800', 'Closed');
  await expectRow(reloaded, 4, 'East', '1200', 'Open');
});
