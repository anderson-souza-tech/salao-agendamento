import { createHmac } from 'node:crypto';
import type { Page } from '@playwright/test';
import { expect, expectAccessible, expectNoSideScroll, fillCustomer, openNextWeek, slots, test } from './helpers';

const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const choose = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

async function reserveAndReachPayment(page: Page, service: string) {
  await openNextWeek(page, service);
  await slots(page).nth(5).click();
  await fillCustomer(page);
  await choose(page, 'Reservar e pagar');
  await expect(heading(page)).toHaveText('Simulador de pagamento');
}

test('confirms after an approved payment, without reloading by hand', async ({ page }) => {
  await reserveAndReachPayment(page, 'Corte');
  await choose(page, 'Aprovar');
  await expect(heading(page)).toHaveText('Agendamento confirmado', { timeout: 15_000 });
  await expect(page.locator('body')).not.toContainText(/maria|99999/i);
  await expectAccessible(page);
  await expectNoSideScroll(page);
});

test('returning from payment does not confirm by itself', async ({ page }) => {
  await reserveAndReachPayment(page, 'Corte');
  await choose(page, 'Voltar sem pagar');
  await expect(heading(page)).toHaveText(/Horário reservado/);
  await page.goto(`${page.url()}?collection_status=approved&status=approved&payment_id=1`);
  await expect(heading(page)).toHaveText(/Horário reservado/);
  await expectAccessible(page);
});

test('lets the customer try again after a rejection', async ({ page }) => {
  await reserveAndReachPayment(page, 'Manicure');
  await choose(page, 'Recusar');
  await expect(page.getByText('O pagamento foi recusado')).toBeVisible({ timeout: 15_000 });
  await expectAccessible(page);
  await choose(page, 'Ir para o pagamento');
  await choose(page, 'Aprovar');
  await expect(heading(page)).toHaveText('Agendamento confirmado', { timeout: 15_000 });
});

test('does not confirm a payment with the wrong amount', async ({ page }) => {
  await reserveAndReachPayment(page, 'Pedicure');
  await choose(page, 'Aprovar com valor errado');
  await expect(heading(page)).toHaveText(/Horário reservado/);
  await page.waitForTimeout(5000);
  await page.reload();
  await expect(heading(page)).toHaveText(/Horário reservado/);
});

test('the webhook refuses missing, forged and replayed signatures', async ({ request }) => {
  const url = '/api/webhooks/mercadopago?data.id=1&type=payment';
  const sign = (ts: number, secret: string) =>
    `ts=${ts},v1=${createHmac('sha256', secret).update(`id:1;request-id:r;ts:${ts};`).digest('hex')}`;
  const send = async (signature: string) =>
    (await request.post(url, { headers: { 'x-signature': signature, 'x-request-id': 'r' } })).status();
  const now = Math.floor(Date.now() / 1000);

  expect((await request.post(url)).status()).toBe(401);
  expect(await send(sign(now, 'outro'))).toBe(401);
  expect(await send(sign(now - 3600, 'segredo-de-teste'))).toBe(401);
  expect(await send(sign(now, 'segredo-de-teste'))).toBe(200);
  expect((await request.get(url)).status()).toBe(405);
});

test('the simulator does not exist for an unknown checkout', async ({ page }) => {
  expect((await page.goto('/simulador/inventado'))?.status()).toBe(404);
});
