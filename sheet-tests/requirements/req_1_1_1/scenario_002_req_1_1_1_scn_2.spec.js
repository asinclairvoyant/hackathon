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

test('opening Q3 Sales from the home page shows the seeded editor state with the same last updated value', async ({ page }) => {
  await page.goto('/');
  const homeUpdated = await lastUpdatedValue(page);
  await page.getByRole('link', { name: 'Q3 Sales', exact: true }).click();
  await expectQ3SalesEditor(page);
  const editorText = await page.locator('body').innerText();
  expect(editorText).toMatch(/Last updated:/i);
  expect(editorText).toContain(homeUpdated);
});

test('the workbook state remains persisted after refreshing the editor page', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: 'Q3 Sales', exact: true }).click();
  await expectQ3SalesEditor(page);
  await page.reload();
  await expectQ3SalesEditor(page);
});

test('reopening Q3 Sales from the home page entry point restores the same state and last updated time', async ({ page }) => {
  await page.goto('/');
  const homeUpdated = await lastUpdatedValue(page);
  await page.getByRole('link', { name: 'Q3 Sales', exact: true }).click();
  await expectQ3SalesEditor(page);
  await page.goto('/');
  const reopenedUpdated = await lastUpdatedValue(page);
  expect(reopenedUpdated).toBe(homeUpdated);
  await page.getByRole('link', { name: 'Q3 Sales', exact: true }).click();
  await expectQ3SalesEditor(page);
  const editorText = await page.locator('body').innerText();
  expect(editorText).toMatch(/Last updated:/i);
  expect(editorText).toContain(reopenedUpdated);
});
