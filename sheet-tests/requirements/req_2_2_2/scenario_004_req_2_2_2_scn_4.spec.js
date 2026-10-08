const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_2_2_2_q3_sales_formulas.json

async function openQ3Sales(page) {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name: 'Q3 Sales', exact: true });
  await expect(workbookLink).toBeVisible();
  await workbookLink.click();
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
}

async function visibleTextboxValues(page) {
  const textboxes = page.getByRole('textbox');
  const count = await textboxes.count();
  const values = [];
  for (let index = 0; index < count; index += 1) {
    const textbox = textboxes.nth(index);
    if (await textbox.isVisible()) {
      values.push(await textbox.inputValue());
    }
  }
  return values;
}

test('inserting a column left of B adjusts a shifted formula reference, keeps its result, and persists after refresh', async ({ page }) => {
  await openQ3Sales(page);
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid.getByRole('gridcell', { name: 'C1', exact: true })).toHaveText('2000');

  await grid.getByRole('columnheader', { name: 'B', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Insert 1 column left', exact: true }).click();

  const formulaCell = grid.getByRole('gridcell', { name: 'D1', exact: true });
  await expect(formulaCell).toHaveText('2000');
  await formulaCell.click();
  const bar = await visibleTextboxValues(page);
  const body = await page.locator('body').innerText();
  expect(bar.includes('=C2+C3') || body.includes('=C2+C3'), 'the adjusted formula should be displayed').toBe(true);

  await page.reload();
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  const gridAfter = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  const formulaCellAfter = gridAfter.getByRole('gridcell', { name: 'D1', exact: true });
  await expect(formulaCellAfter).toHaveText('2000');
  await formulaCellAfter.click();
  const barAfter = await visibleTextboxValues(page);
  const bodyAfter = await page.locator('body').innerText();
  expect(barAfter.includes('=C2+C3') || bodyAfter.includes('=C2+C3'), 'the adjusted formula should persist').toBe(true);
});

test('deleting a column that a formula references directly displays #REF! and preserves the remaining data, persisting after refresh', async ({ page }) => {
  await openQ3Sales(page);
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid.getByRole('gridcell', { name: 'C1', exact: true })).toHaveText('2000');

  await grid.getByRole('columnheader', { name: 'B', exact: true }).click({ button: 'right' });
  await page.getByRole('menuitem', { name: 'Delete column', exact: true }).click();

  await expect(grid.getByRole('gridcell', { name: 'B1', exact: true })).toHaveText('#REF!');
  await expect(grid.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(grid.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');

  await page.reload();
  await page.getByRole('tab', { name: 'Sheet1', exact: true }).click();
  const gridAfter = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(gridAfter.getByRole('gridcell', { name: 'B1', exact: true })).toHaveText('#REF!');
  await expect(gridAfter.getByRole('gridcell', { name: 'A2', exact: true })).toHaveText('East');
  await expect(gridAfter.getByRole('gridcell', { name: 'A3', exact: true })).toHaveText('North');
});
