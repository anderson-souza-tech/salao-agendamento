import { expect, expectNoSideScroll, openNextWeek, slots, test } from './helpers';

for (const width of [320, 768, 1024, 1440]) {
  test(`no side scroll and comfortable targets at ${width}px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 800 });
    await openNextWeek(page, 'Corte');
    await expectNoSideScroll(page);
    const heights = await page.locator('.choice').evaluateAll((els) => els.map((el) => el.getBoundingClientRect().height));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(44);
    await slots(page).first().click();
    await expect(page.getByRole('button', { name: 'Reservar e pagar' })).toBeVisible();
    await expectNoSideScroll(page);
  });
}

test('captures the screens for review', async ({ page }) => {
  const shot = (name: string) => page.screenshot({ path: `test-results/telas/${name}.png`, fullPage: true });
  await page.goto('/');
  await shot('1-servicos');
  await openNextWeek(page, 'Corte');
  await shot('2-horario');
  await slots(page).nth(3).click();
  await page.getByRole('button', { name: 'Reservar e pagar' }).click();
  await expect(page.getByLabel('Nome completo')).toBeFocused();
  await shot('3-dados-com-erros');
  await page.setViewportSize({ width: 1280, height: 800 });
  await openNextWeek(page, 'Corte');
  await shot('4-horario-desktop');
});
