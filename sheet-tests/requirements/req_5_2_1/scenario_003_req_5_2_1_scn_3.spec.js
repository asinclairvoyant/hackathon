const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_5_2_1_q3_sales_boundary.json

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

const BOUNDARY_MESSAGE = 'Please enter a number from 0 to 100';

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

async function editCell(page, g, coord, value) {
  await cell(g, coord).dblclick();
  const editor = page.getByRole('textbox', { name: `Edit ${coord}`, exact: true });
  await expect(editor).toBeVisible();
  await editor.fill(value);
  await editor.press('Enter');
}

test('entering 101 in B3 under the persisted multi-cell 0-to-100 rule displays the from-to message and leaves 800 in place', async ({ page }) => {
  const g = await openWorkbook(page);
  await expectSeededCells(g);
  await editCell(page, g, 'B3', '101');
  await expect(page.getByText(BOUNDARY_MESSAGE)).toBeVisible();
  await expect(cell(g, 'B3')).toHaveText('800');
});

test('the persisted 0-to-100 rule covers the multi-cell B2:B4 range, stays active after refresh, and the seeded values remain persisted', async ({ page }) => {
  const g = await openWorkbook(page);
  await editCell(page, g, 'B2', '101');
  await expect(page.getByText(BOUNDARY_MESSAGE)).toBeVisible();
  await expect(cell(g, 'B2')).toHaveText('1200');
  await page.reload();
  const reloaded = grid(page);
  await expect(reloaded).toBeVisible();
  await expectSeededCells(reloaded);
  await editCell(page, reloaded, 'B3', '101');
  await expect(page.getByText(BOUNDARY_MESSAGE)).toBeVisible();
  await expect(cell(reloaded, 'B3')).toHaveText('800');
});
