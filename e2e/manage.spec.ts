import { existsSync, readdirSync, readFileSync, rmSync } from 'node:fs';
import type { Page } from '@playwright/test';
import { createDb } from '../src/db';
import { TEST_URL } from '../playwright.config';
import { expect, expectAccessible, expectNoSideScroll, fillCustomer, openNextWeek, slots, test } from './helpers';

const db = createDb(TEST_URL);
test.afterAll(() => db.$disconnect());
test.beforeEach(() => rmSync('.mail', { recursive: true, force: true }));

type Mail = { to: string; subject: string; text: string };
const mails = (): Mail[] =>
  existsSync('.mail') ? readdirSync('.mail').sort().map((f) => JSON.parse(readFileSync(`.mail/${f}`, 'utf8'))) : [];
const subjects = () => mails().map((m) => m.subject.split(' |')[0]);
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const row = (page: Page, term: string) => page.locator('dl > div', { hasText: term }).locator('dd');

/** Agenda, paga e devolve o endereço que chegou por e-mail. */
async function bookAndGetLink(page: Page, service: string): Promise<string> {
  await openNextWeek(page, service);
  await slots(page).nth(8).click();
  await fillCustomer(page);
  await page.getByRole('button', { name: 'Reservar e pagar' }).click();
  await page.getByRole('button', { name: 'Aprovar', exact: true }).click();
  await expect(heading(page)).toHaveText('Agendamento confirmado', { timeout: 15_000 });
  await expect.poll(subjects, { timeout: 10_000 }).toEqual(['Agendamento confirmado']);
  return new URL(/https?:\S+\/agendamento\/\S+/.exec(mails()[0]!.text)![0]).pathname;
}

test('the e-mailed link shows the booking and is kept private', async ({ page }) => {
  const link = await bookAndGetLink(page, 'Corte');
  const response = await page.goto(link);
  expect(response?.headers()['referrer-policy']).toBe('same-origin');
  expect(response?.headers()['x-robots-tag']).toContain('noindex');
  expect(response?.headers()['cache-control']).toContain('no-store');
  await expect(row(page, 'Situação')).toHaveText('Confirmado');
  await expect(row(page, 'Pagamento')).toHaveText('Pago');
  await expectAccessible(page);
  await expectNoSideScroll(page);
});

test('an invalid link reveals nothing', async ({ page }) => {
  for (const path of ['abc', 'A'.repeat(43), `${'A'.repeat(43)}/cancelar`, `${'A'.repeat(43)}/remarcar`]) {
    expect((await page.goto(`/agendamento/${path}`))?.status(), path).toBe(404);
  }
});

test('cancels with refund, e-mails the customer and frees the time', async ({ page }) => {
  const link = await bookAndGetLink(page, 'Escova');
  await page.goto(link);
  await page.getByRole('link', { name: 'Cancelar' }).click();
  await expect(page.getByText('Você receberá de volta o valor integral')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Cancelar e receber reembolso' }).click();

  await expect(page.getByText('Agendamento cancelado.')).toBeVisible();
  await expect(row(page, 'Situação')).toHaveText('Cancelado');
  await expect.poll(subjects).toContain('Agendamento cancelado');
  await expect.poll(async () => (await page.reload(), row(page, 'Pagamento').textContent())).toBe('Reembolsado');
  await expect(page.getByRole('link', { name: /Cancelar|Remarcar/ })).toHaveCount(0);
  await expectAccessible(page);
});

test('with less than 24 hours: one rescheduling with a warning, then no refund and no new rescheduling', async ({ page }) => {
  const link = await bookAndGetLink(page, 'Manicure');
  const soon = new Date(Date.now() + 23 * 60 * 60_000);
  soon.setUTCMinutes(0, 0, 0);
  const booking = await db.booking.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
  await db.booking.update({ where: { id: booking.id }, data: { startsAt: soon, endsAt: new Date(soon.getTime() + 45 * 60_000) } });

  await page.goto(link);
  await expect(page.getByText('você ainda pode remarcar uma única vez')).toBeVisible();
  await page.getByRole('link', { name: 'Remarcar' }).click();
  await expect(heading(page)).toHaveText('Remarcar');
  await expect(page.getByText('Faltam menos de 24 horas.')).toBeVisible();
  await page.getByRole('link', { name: 'Próximos dias' }).click();
  await slots(page).last().click();
  await expect(heading(page)).toHaveText('Confirmar novo horário?');
  await expect(page.getByText('Faltam menos de 24 horas.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar remarcação' }).click();

  await expect(page.getByText('Agendamento remarcado.')).toBeVisible();
  await expect(page.getByText('já foi remarcado com menos de 24 horas')).toBeVisible();
  await expect(page.getByRole('link', { name: 'Remarcar' })).toHaveCount(0);
  await page.goto(`${link}/remarcar`);
  await expect(heading(page)).toHaveText('Seu agendamento');
  await page.getByRole('link', { name: 'Cancelar' }).click();
  await expect(page.getByText('Você não receberá reembolso.')).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Cancelar sem reembolso' }).click();
  await expect(row(page, 'Situação')).toHaveText('Cancelado');
  await expect(row(page, 'Pagamento')).toHaveText('Pago');
});

test('stops if the refund deadline passes while the customer decides', async ({ page }) => {
  const link = await bookAndGetLink(page, 'Pedicure');
  await page.goto(`${link}/cancelar`);
  const soon = new Date(Date.now() + 23 * 60 * 60_000);
  soon.setUTCMinutes(0, 0, 0);
  const booking = await db.booking.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
  await db.booking.update({ where: { id: booking.id }, data: { startsAt: soon, endsAt: new Date(soon.getTime() + 45 * 60_000) } });
  await page.getByRole('button', { name: 'Cancelar e receber reembolso' }).click();
  await expect(page.getByText('Nada foi cancelado')).toBeVisible();
  await expect(page.getByText('Você não receberá reembolso.')).toBeVisible();
});

test('reschedules and e-mails the new time', async ({ page }) => {
  const link = await bookAndGetLink(page, 'Coloração');
  await page.goto(link);
  const before = await row(page, 'Horário').textContent();
  await page.getByRole('link', { name: 'Remarcar' }).click();
  await expect(heading(page)).toHaveText('Remarcar');
  await page.getByRole('link', { name: 'Próximos dias' }).click();
  await expect(page.getByRole('link', { name: 'Dias anteriores' })).toBeVisible();
  await expectAccessible(page);
  await expectNoSideScroll(page);
  const chosen = slots(page).last();
  const time = await chosen.textContent();
  expect(time).not.toBe(before);
  await chosen.click();
  await expect(heading(page)).toHaveText('Confirmar novo horário?');
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Confirmar remarcação' }).click();
  await expect(page.getByText('Agendamento remarcado.')).toBeVisible();
  await expect(row(page, 'Horário')).toHaveText(time!);
  await expect(row(page, 'Pagamento')).toHaveText('Pago');
  await expect.poll(subjects).toContain('Agendamento remarcado');
});

test('keeps the current time when the new one was taken meanwhile', async ({ page }) => {
  const link = await bookAndGetLink(page, 'Corte');
  await page.goto(link);
  const before = await row(page, 'Horário').textContent();
  const booking = await db.booking.findFirstOrThrow({ orderBy: { createdAt: 'desc' } });
  await page.goto(`${link}/remarcar?inicio=2020-01-01T12:00:00.000Z`);
  await page.getByRole('button', { name: 'Confirmar remarcação' }).click();
  await expect(page.getByText('Seu horário atual foi mantido')).toBeVisible();
  await page.goto(link);
  await expect(row(page, 'Horário')).toHaveText(before!);
  expect(await db.bookingBlock.count({ where: { bookingId: booking.id } })).toBe(3);
});

test('never sends the link to another site', async ({ page }) => {
  const link = await bookAndGetLink(page, 'Corte');
  await page.goto(link);
  let referer: string | undefined = 'não chamado';
  await page.context().route('http://127.0.0.1:9/**', async (route) => {
    referer = route.request().headers()['referer'];
    await route.fulfill({ body: 'ok', contentType: 'text/html' });
  });
  await page.evaluate(() => {
    location.href = 'http://127.0.0.1:9/fora';
  });
  await page.waitForURL('http://127.0.0.1:9/fora');
  expect(referer).toBeUndefined();
});

test('cancels without JavaScript', async ({ page, browser }) => {
  const link = await bookAndGetLink(page, 'Manicure');
  const plain = await (await browser.newContext({ javaScriptEnabled: false, baseURL: 'http://localhost:3200' })).newPage();
  await plain.goto(`${link}/cancelar`);
  await plain.getByRole('button', { name: 'Cancelar e receber reembolso' }).click();
  await expect(row(plain, 'Situação')).toHaveText('Cancelado');
});
