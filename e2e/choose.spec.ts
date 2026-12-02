import { expect, expectAccessible, expectNoSideScroll, openNextWeek, slots, test } from './helpers';

test('lists services by category with price and duration', async ({ page }) => {
  await page.goto('/');
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Cabelo', 'Unhas']);
  await expect(page.getByRole('link', { name: /^Coloração/ })).toContainText('2h');
  await expect(page.getByRole('link', { name: /^Corte/ })).toContainText(/R\$\s80,00/);
  await expectAccessible(page);
  await expectNoSideScroll(page);
});

test('offers only professionals who perform the service', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /^Manicure/ }).click();
  const options = page.getByRole('navigation', { name: 'Com quem?' }).getByRole('link');
  await expect(options).toHaveText(['Qualquer profissional', 'Caio (exemplo)']);
});

test('shows free times, marks the choices and is accessible', async ({ page }) => {
  await openNextWeek(page, 'Corte', 'Bia (exemplo)');
  await expect(page.getByRole('link', { name: 'Bia (exemplo)' })).toHaveAttribute('aria-current', 'true');
  await expect(page.locator('[aria-current="date"]')).toHaveCount(1);
  await expect(slots(page).first()).toHaveText('09:00');
  await expect(slots(page).last()).toHaveText('17:15');
  await expectAccessible(page);
  await expectNoSideScroll(page);
});

test('days without times cannot be chosen', async ({ page }) => {
  await openNextWeek(page, 'Corte');
  // O salão de exemplo não abre domingo nem segunda.
  await expect(page.getByRole('navigation', { name: 'Que dia?' }).getByText('sem horários')).toHaveCount(2);
});

test('has no previous days before today nor next days after 60 days', async ({ page }) => {
  await page.goto('/');
  await page.getByRole('link', { name: /^Corte/ }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Corte');
  await expect(page.getByRole('link', { name: 'Dias anteriores' })).toHaveCount(0);
  const url = new URL(page.url());
  await page.goto(`${url.pathname}?semana=2099-01-01`);
  await expect(page.getByRole('link', { name: 'Próximos dias' })).toHaveCount(0);
  await expect(page.getByRole('link', { name: 'Dias anteriores' })).toBeVisible();
});

test('survives forged addresses', async ({ page }) => {
  for (const path of ['/agendar/abc', '/agendar/0', '/agendar/999999', '/reserva/abc']) {
    const response = await page.goto(path);
    expect(response?.status(), path).toBe(404);
    await expect(page.getByRole('heading', { level: 1 })).toHaveText('Página não encontrada');
  }
});

test('works from service to form using only the keyboard', async ({ page }) => {
  await openNextWeek(page, 'Corte');
  const first = slots(page).first();
  for (let i = 0; i < 40 && !(await first.evaluate((el) => el === document.activeElement)); i++) await page.keyboard.press('Tab');
  await expect(first).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Confira e informe seus dados');
});
