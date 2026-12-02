import { expect, expectAccessible, expectNoSideScroll, fillCustomer, openNextWeek, slots, test } from './helpers';

const submit = { name: 'Reservar e pagar' };

test('reserves and then stops offering the time', async ({ page }) => {
  await openNextWeek(page, 'Coloração');
  const agenda = page.url();
  await slots(page).first().click();
  await expect(page.getByText('Coloração (2h)')).toBeVisible();
  await expectAccessible(page);
  await expectNoSideScroll(page);
  await fillCustomer(page);
  await page.getByRole('button', submit).click();

  await page.getByRole('button', { name: 'Voltar sem pagar' }).click();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText(/Horário reservado até \d{2}:\d{2}/);
  await expect(page.getByText('Aguardando o pagamento')).toBeVisible();
  await expect(page.locator('body')).not.toContainText(/maria|99999/i);
  await expect(page.locator('meta[name="robots"]')).toHaveAttribute('content', /noindex/);
  await expectAccessible(page);

  await page.goto(agenda);
  await expect(slots(page).first()).not.toHaveText('09:00');
});

test('shows each error next to its field, focuses the first and keeps what was typed', async ({ page }) => {
  await openNextWeek(page, 'Manicure');
  await slots(page).first().click();
  await page.getByLabel('E-mail').fill('maria@example.com');
  await page.getByLabel('Celular com DDD').fill('123');
  await page.getByLabel(/aceito a política/).check();
  await page.getByRole('button', submit).click();

  await expect(page.getByLabel('Nome completo')).toBeFocused();
  await expect(page.getByLabel('Nome completo')).toHaveAccessibleDescription(/Informe seu nome/);
  await expect(page.getByLabel('Celular com DDD')).toHaveAccessibleDescription(/celular com DDD/);
  await expect(page.getByLabel('Celular com DDD')).toHaveValue('123');
  await expect(page.getByLabel('E-mail')).toHaveValue('maria@example.com');
  await expect(page.getByLabel('E-mail')).not.toHaveAttribute('aria-invalid');
  await expect(page.getByLabel(/aceito a política/)).toBeChecked();
  await expectAccessible(page);
});

test('tells the second person that the time is gone', async ({ page, browser }) => {
  await openNextWeek(page, 'Pedicure');
  await slots(page).last().click();
  await expect(page.getByRole('button', submit)).toBeVisible();
  const other = await (await browser.newContext()).newPage();
  await other.goto(page.url());
  await fillCustomer(other);
  await other.getByRole('button', submit).click();
  await expect(other.getByRole('heading', { level: 1 })).toHaveText('Simulador de pagamento');

  await fillCustomer(page);
  await page.getByRole('button', submit).click();
  const alert = page.getByRole('alert').filter({ hasText: 'não está mais disponível' });
  await expect(alert).toBeFocused();
  await expect(alert.getByRole('link', { name: 'Ver horários livres' })).toBeVisible();
  await expectAccessible(page);
});

test('works without JavaScript', async ({ browser }) => {
  const page = await (await browser.newContext({ javaScriptEnabled: false, baseURL: 'http://localhost:3200' })).newPage();
  await openNextWeek(page, 'Escova');
  await slots(page).last().click();
  await fillCustomer(page);
  await page.getByRole('button', submit).click();
  await page.getByRole('button', { name: 'Voltar sem pagar' }).click();
  await page.getByRole('button', { name: 'Ir para o pagamento' }).click();
  await page.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await page.waitForURL(/reserva/);
  await page.waitForTimeout(1500);
  await page.reload();
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Agendamento confirmado');
});

test('uses the server price even if the form is tampered with', async ({ page }) => {
  await openNextWeek(page, 'Escova');
  await slots(page).first().click();
  await fillCustomer(page);
  await page.locator('form').evaluate((form) => form.insertAdjacentHTML('beforeend', '<input type="hidden" name="priceCents" value="1">'));
  await page.getByRole('button', submit).click();
  await expect(page.getByText(/Escova: R\$\s70,00/)).toBeVisible();
});
