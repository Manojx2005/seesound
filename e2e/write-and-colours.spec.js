// Writing a sheet and practising it, and finding one's own colours, in a real browser.
import { expect, test } from '@playwright/test';

test.beforeEach(async ({ page }) => { await page.addInitScript(() => localStorage.setItem('seesound.lang', 'en')); });

const scrollsSideways = (page) => page.evaluate(() => document.documentElement.scrollWidth > innerWidth);

test('a sheet is written, practised, and still there after a reload', async ({ page }) => {
  await page.goto('/#learn');
  const openSheets = () => page.getByRole('button', { name: /sheet music/i }).first().click();
  await openSheets();
  await page.getByRole('button', { name: /Write your own sheet/ }).click();
  for (const name of ['C Do', 'E Mi', 'G Sol']) await page.getByRole('button', { name, exact: true }).first().click();
  await page.getByRole('textbox').fill('Three notes');
  expect(await scrollsSideways(page)).toBe(false);
  await page.getByRole('button', { name: 'Practise', exact: true }).click();
  await expect(page.getByText('1/3')).toBeVisible();
  await page.reload();
  await openSheets();
  await page.getByRole('button', { name: 'Change Three notes' }).click();
  await expect(page.locator('.write-line ellipse')).toHaveCount(3);
});

test('a sheet changed from practice is practised as changed, and changed again from there', async ({ page }) => {
  await page.goto('/#learn');
  await page.getByRole('button', { name: /sheet music/i }).first().click();
  await page.getByRole('button', { name: /Write your own sheet/ }).click();
  const press = (name) => page.getByRole('button', { name, exact: true }).first().click();
  const change = async () => { await press('More'); await press('Change this sheet'); };
  for (const name of ['C Do', 'E Mi', 'G Sol', 'Practise']) await press(name);
  await expect(page.getByText('1/3')).toBeVisible();
  await change();
  await press('A La');
  await press('Close the sheet');
  await expect(page.getByText('1/4')).toBeVisible();
  await change();
  await expect(page.locator('.write-line ellipse')).toHaveCount(4);
});

test('seven taps give the app its listener’s colours', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('button', { name: /note colours/i }).first().click();
  await page.getByRole('button', { name: /Find your own colours/ }).click();
  const swatches = page.locator('.colour-swatches button');
  await expect(swatches).toHaveCount(12);
  for (let i = 0; i < 7; i += 1) {
    await expect(page.locator('.colour-swatches')).toHaveAttribute('data-answered', 'false');
    await swatches.nth(i).click();
    await expect(page.locator('.colour-dots span[style]')).toHaveCount(i + 1);
  }
  await page.getByRole('button', { name: 'Use my colours' }).click();
  await expect(page.locator('.colour-game')).toHaveCount(0);
  const colours = await page.evaluate(() => JSON.parse(localStorage.getItem('seesound.colours')));
  expect(new Set(colours).size).toBeGreaterThanOrEqual(7);
});
