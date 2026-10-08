const { test, expect } = require('@playwright/test');

// ARC_BENCH_SEED: req_1_1_1_q3_sales.json

async function lastUpdatedValue(page) {
  const bodyText = await page.locator('body').innerText();
  const match = bodyText.match(/Last updated:\s*([^\n]+)/i);
  expect(match, 'a "Last updated: <value>" label should be present').not.toBeNull();
  return match[1].trim();
}

async function expectQ3SalesEditor(page) {
  await expect(page.getByText('Q3 Sales', { exact: true }).first()).toBeVisible();
  const sheet1Tab = page.getByRole('tab', { name: 'Sheet1', exact: true });
  await expect(sheet1Tab).toBeVisible();
  await expect(sheet1Tab).toHaveAttribute('aria-selected', 'true');
  const grid = page.getByRole('grid', { name: 'Worksheet grid', exact: true });
  await expect(grid).toBeVisible();
  await expect(grid).toHaveAttribute('aria-multiselectable', 'true');
  const cellA1 = grid.getByRole('gridcell', { name: 'A1', exact: true });
  await expect(cellA1).toBeVisible();
  await expect(cellA1).toHaveText('Region');
}

test('home page shows the Q3 Sales record with its last updated value and a link named Q3 Sales', async ({ page }) => {
  await page.goto('/');
  const workbookLink = page.getByRole('link', { name: 'Q3 Sales', exact: true });
  await expect(workbookLink).toBeVisible();
  await expect(workbookLink).toHaveText('Q3 Sales');
  const updated = await lastUpdatedValue(page);
  expect(updated.length).toBeGreaterThan(0);
});

test('clicking the Q3 Sales entry opens its editor with the same last updated value and seeded state', async ({ page }) => {
  await page.goto('/');
  const homeUpdated = await lastUpdatedValue(page);
  await page.getByRole('link', { name: 'Q3 Sales', exact: true }).click();
  await expectQ3SalesEditor(page);
  const editorText = await page.locator('body').innerText();
  expect(editorText).toMatch(/Last updated:/i);
  expect(editorText).toContain(homeUpdated);
});

test('refreshing the editor page keeps the same workbook, worksheet, and grid value', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Q3 Sales', exact: true }).click();
  await expectQ3SalesEditor(page);
  await page.reload();
  await expectQ3SalesEditor(page);
});

test('the exact editor page entry opens the same workbook state in a new browser session', async ({ page, browser }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Q3 Sales', exact: true }).click();
  await expectQ3SalesEditor(page);
  const editorUrl = page.url();
  const context = await browser.newContext();
  const freshPage = await context.newPage();
  await freshPage.goto(editorUrl);
  await expectQ3SalesEditor(freshPage);
  await context.close();
});
