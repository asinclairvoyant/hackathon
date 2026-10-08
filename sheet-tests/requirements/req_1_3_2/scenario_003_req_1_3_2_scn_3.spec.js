const { test, expect } = require('@playwright/test');
const fs = require('fs');

// ARC_BENCH_SEED: req_1_1_1_q3_sales.json

async function openQ3Sales(page) {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name: 'Q3 Sales', exact: true });
  await expect(workbookLink).toBeVisible();
  await workbookLink.click();
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
  await expect(grid.getByRole('gridcell', { name: 'A1', exact: true })).toHaveText('Region');
}

async function enterCellValue(page, coordinate, value) {
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  const cell = grid.getByRole('gridcell', { name: coordinate, exact: true });
  await cell.click();
  await page.keyboard.type(value);
  await page.keyboard.press('Enter');
}

async function enterSalesData(page) {
  await enterCellValue(page, 'A2', 'East');
  await enterCellValue(page, 'B2', '1200');
  await enterCellValue(page, 'A3', 'North');
  await enterCellValue(page, 'B3', '800');
}

async function selectCell(page, coordinate) {
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await grid.getByRole('gridcell', { name: coordinate, exact: true }).click();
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

async function gridText(page) {
  return page.getByRole('grid', { name: 'Worksheet grid', exact: true }).innerText();
}

function normalizeCsv(text) {
  return text.replace(/\r\n/g, '\n').replace(/\n$/, '');
}

async function exportedCsvText(page) {
  const downloadPromise = page.waitForEvent('download');
  await page.getByRole('button', { name: 'Export CSV', exact: true }).click();
  const download = await downloadPromise;
  expect(download.suggestedFilename()).toMatch(/\.csv$/i);
  const filePath = await download.path();
  return fs.readFileSync(filePath, 'utf8');
}

test('a formula cell exports its calculated result rather than the formula expression', async ({ page }) => {
  await openQ3Sales(page);
  await enterSalesData(page);
  await enterCellValue(page, 'B4', '=B2+B3');
  const b4 = page.getByRole('grid', { name: 'Worksheet grid', exact: true }).getByRole('gridcell', { name: 'B4', exact: true });
  await expect(b4).toHaveText('2000');
  const csv = normalizeCsv(await exportedCsvText(page));
  expect(csv).toBe('Region,\nEast,1200\nNorth,800\n,2000');
});

test('export leaves the active worksheet, grid values, and formula bar content unchanged, and refresh keeps the same state', async ({ page }) => {
  await openQ3Sales(page);
  await enterSalesData(page);
  await enterCellValue(page, 'B4', '=B2+B3');
  await selectCell(page, 'B4');
  const formulaShown = (await visibleTextboxValues(page)).includes('=B2+B3')
    || (await page.locator('body').innerText()).includes('=B2+B3');
  expect(formulaShown, 'the formula bar should display the formula expression while the formula cell is selected').toBe(true);
  const sheet1Tab = page.getByRole('tab', { name: 'Sheet1', exact: true });
  await expect(sheet1Tab).toHaveAttribute('aria-selected', 'true');
  const beforeGrid = await gridText(page);
  const beforeBar = await visibleTextboxValues(page);

  await exportedCsvText(page);

  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid.getByRole('gridcell', { name: 'B4', exact: true })).toHaveText('2000');
  await expect(sheet1Tab).toHaveAttribute('aria-selected', 'true');
  expect(await gridText(page)).toBe(beforeGrid);
  expect(await visibleTextboxValues(page)).toEqual(beforeBar);

  await page.reload();
  await expect(sheet1Tab).toHaveAttribute('aria-selected', 'true');
  await expect(grid.getByRole('gridcell', { name: 'B4', exact: true })).toHaveText('2000');
  await selectCell(page, 'B4');
  expect(await gridText(page)).toBe(beforeGrid);
  expect(await visibleTextboxValues(page)).toEqual(beforeBar);
});
