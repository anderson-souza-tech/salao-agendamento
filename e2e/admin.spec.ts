import { randomUUID } from 'node:crypto';
import type { Page } from '@playwright/test';
import { TEST_URL } from '../playwright.config';
import { createDb } from '../src/db';
import { createAdmin } from '../src/services/auth';
import { expect, expectAccessible, expectNoSideScroll, openNextWeek, slots, test } from './helpers';

const db = createDb(TEST_URL);
const EMAIL = 'painel@example.com';
const PASSWORD = randomUUID();
const heading = (page: Page) => page.getByRole('heading', { level: 1 });

test.beforeEach(async () => {
  await db.loginAttempt.deleteMany();
  await createAdmin(db, EMAIL, PASSWORD);
});
test.afterAll(async () => {
  await db.adminSession.deleteMany();
  await db.adminUser.deleteMany();
  await db.$disconnect();
});

async function enter(page: Page, password: string = PASSWORD) {
  await page.goto('/admin/login');
  await page.getByLabel('E-mail').fill(EMAIL);
  await page.getByLabel('Senha').fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await expect(page).toHaveURL(password === PASSWORD ? /\/admin$/ : /erro=/);
}

async function newBooking(hoursFromNow: number) {
  const professional = await db.professional.findFirstOrThrow({ where: { name: { startsWith: 'Ana' } } });
  const service = await db.service.findFirstOrThrow({ where: { name: 'Corte' } });
  const startsAt = new Date(Date.now() + hoursFromNow * 3_600_000);
  startsAt.setUTCMinutes(0, 0, 0);
  return db.booking.create({
    data: {
      serviceId: service.id, professionalId: professional.id, status: 'CONFIRMED', startsAt, endsAt: new Date(startsAt.getTime() + 45 * 60_000),
      holdExpiresAt: new Date(), priceCents: 8000, customerName: 'Maria Silva', customerPhone: '11999990000',
      customerEmail: 'maria@example.com', policyVersion: 'v', policyAcceptedAt: new Date(),
    },
  });
}

test('every panel address requires login', async ({ page }) => {
  const { id } = await newBooking(48);
  for (const path of ['', '/servicos', '/servicos/novo', '/profissionais', '/profissionais/novo', '/bloqueios', `/agendamento/${id}`]) {
    await page.goto(`/admin${path}`);
    await expect(page, path).toHaveURL(/\/admin\/login$/);
    await expect(page.locator('body')).not.toContainText('Maria');
  }
  await expectAccessible(page);
});

test('refuses a forged cookie and a wrong password', async ({ page, context }) => {
  await context.addCookies([{ name: 'admin_session', value: 'A'.repeat(43), domain: 'localhost', path: '/admin' }]);
  await page.goto('/admin');
  await expect(page).toHaveURL(/login/);
  await enter(page, 'errada');
  await expect(page.getByText('E-mail ou senha incorretos.')).toBeVisible();
  await expectAccessible(page);
});

test('the cookie cannot be read by scripts and logout ends the session', async ({ page, context }) => {
  await enter(page);
  await expect(heading(page)).toHaveText('Agenda');
  const [cookie] = (await context.cookies('http://localhost:3200/admin')).filter((c) => c.name === 'admin_session');
  expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Strict', path: '/admin' });
  expect((await context.cookies('http://localhost:3200/')).map((c) => c.name)).not.toContain('admin_session');
  await page.getByRole('button', { name: 'Sair' }).click();
  await expect(page).toHaveURL(/login/);
  await context.addCookies([cookie!]);
  await page.goto('/admin');
  await expect(page).toHaveURL(/login/);
});

test('an action cannot be replayed after logout', async ({ page }) => {
  await enter(page);
  await page.goto('/admin/servicos/novo');
  await db.adminSession.deleteMany();
  await page.getByLabel('Nome').fill('Serviço invasor');
  await page.getByLabel('Preço em reais').fill('1,00');
  await page.getByRole('button', { name: 'Salvar serviço' }).click();
  await expect(page).toHaveURL(/login/);
  expect(await db.service.count({ where: { name: 'Serviço invasor' } })).toBe(0);
});

test('creates a service, shows errors keeping what was typed, and offers it on the site', async ({ page }) => {
  const name = `Hidratação ${Date.now()}`;
  await enter(page);
  await page.getByRole('link', { name: 'Serviços' }).click();
  await expect(heading(page)).toHaveText('Serviços');
  await expectAccessible(page);
  await expectNoSideScroll(page);
  await page.getByRole('link', { name: 'Novo serviço' }).click();
  await expect(heading(page)).toHaveText('Novo serviço');
  await page.getByLabel('Nome').fill(name);
  await page.getByLabel('Preço em reais').fill('80.00');
  await page.getByRole('button', { name: 'Salvar serviço' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Informe o preço em reais' })).toBeFocused();
  await expect(page.getByLabel('Nome')).toHaveValue(name);
  await expectAccessible(page);
  await page.getByLabel('Preço em reais').fill('95,50');
  await page.getByRole('button', { name: 'Salvar serviço' }).click();
  await expect(page.getByText('Alterações salvas.')).toBeVisible();

  await page.goto('/');
  await expect(page.getByRole('link', { name: new RegExp(`^${name}`) })).toHaveCount(0);
  await page.goto('/admin/profissionais');
  await page.getByRole('link', { name: /^Bia/ }).click();
  await page.getByLabel(name).check();
  await page.getByRole('button', { name: 'Salvar profissional' }).click();
  await expect(page.getByText('Alterações salvas.')).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('link', { name: new RegExp(`^${name}`) })).toContainText(/95,50/);

  const { id } = await db.service.findFirstOrThrow({ where: { name } });
  await page.goto(`/admin/servicos/${id}`);
  await page.getByLabel('Oferecer no site').uncheck();
  await page.getByRole('button', { name: 'Salvar serviço' }).click();
  await expect(page.getByText('Alterações salvas.')).toBeVisible();
  await page.goto('/');
  await expect(page.getByRole('link', { name: new RegExp(`^${name}`) })).toHaveCount(0);
  await db.professionalService.deleteMany({ where: { serviceId: id } });
  await db.service.delete({ where: { id } });
});

test('creates a category and refuses a repeated name', async ({ page }) => {
  await enter(page);
  await page.goto('/admin/servicos');
  const form = page.getByRole('form', { name: 'Nova categoria' });
  await form.getByLabel('Nome').fill('Unhas');
  await form.getByRole('button').click();
  await expect(page.getByText('Já existe uma categoria com este nome.')).toBeVisible();
  const name = `Pele ${Date.now()}`;
  await form.getByLabel('Nome').fill(name);
  await form.getByRole('button').click();
  await expect(page.getByRole('heading', { name })).toBeVisible();
  await db.category.delete({ where: { name } });
});

test('creates a professional with hours', async ({ page }) => {
  const name = `Duda ${Date.now()}`;
  await enter(page);
  await page.goto('/admin/profissionais/novo');
  await expectAccessible(page);
  await expectNoSideScroll(page);
  await page.getByLabel('Nome', { exact: true }).fill(name);
  await page.getByLabel('Manicure').check();
  const tuesday = page.getByRole('group', { name: 'Terça' });
  await tuesday.getByLabel('1º período, início').fill('10:00');
  await tuesday.getByLabel('1º período, fim').fill('09:00');
  await page.getByRole('button', { name: 'Salvar profissional' }).click();
  await expect(page.getByText('Confira o expediente de terça')).toBeVisible();
  await tuesday.getByLabel('1º período, fim').fill('11:30');
  await page.getByRole('button', { name: 'Salvar profissional' }).click();
  await expect(page.getByText('Alterações salvas.')).toBeVisible();

  await openNextWeek(page, 'Manicure', name);
  await expect(slots(page)).toHaveText(['10:00', '10:15', '10:30', '10:45']);
  const { id } = await db.professional.findFirstOrThrow({ where: { name } });
  await db.shift.deleteMany({ where: { professionalId: id } });
  await db.professionalService.deleteMany({ where: { professionalId: id } });
  await db.professional.delete({ where: { id } });
});

test('blocks a period, lists conflicts and removes the block', async ({ page }) => {
  const booking = await newBooking(72);
  const day = new Date(booking.startsAt.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
  await enter(page);
  await page.goto('/admin/bloqueios');
  await expectAccessible(page);
  await expectNoSideScroll(page);
  await page.getByLabel('Profissional').selectOption({ label: 'Ana (exemplo)' });
  await page.getByLabel('Início').fill(`${day}T00:00`);
  await page.getByLabel('Fim').fill(`${day}T23:45`);
  await page.getByRole('button', { name: 'Bloquear' }).click();
  await expect(page.getByRole('alert').filter({ hasText: 'Maria Silva' })).toBeVisible();
  await db.booking.update({ where: { id: booking.id }, data: { status: 'CANCELED' } });
  await page.getByRole('button', { name: 'Bloquear' }).click();
  await expect(page.getByText('Bloqueio criado.')).toBeVisible();
  await page.getByRole('button', { name: 'Remover' }).click();
  await expect(page.getByText('Nenhum bloqueio.')).toBeVisible();
});

test('agenda: opens the booking and the salon cancels it with refund', async ({ page }) => {
  const { id, startsAt } = await newBooking(5);
  await db.payment.create({ data: { bookingId: id, amountCents: 8000, status: 'APPROVED', providerId: '123' } });
  const day = new Date(startsAt.getTime() - 3 * 3_600_000).toISOString().slice(0, 10);
  await enter(page);
  await page.goto(`/admin?dia=${day}`);
  await expectAccessible(page);
  await expectNoSideScroll(page);
  await page.getByRole('link', { name: /Maria Silva/ }).click();
  await expect(page.getByText('maria@example.com')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Concluído' })).toHaveCount(0);
  await page.getByRole('link', { name: 'Cancelar pelo salão' }).click();
  await expect(page.getByText('Não é possível desfazer.')).toBeVisible();
  await expectAccessible(page);
  await expectNoSideScroll(page);
  await page.getByRole('button', { name: 'Cancelar e reembolsar' }).click();
  await expect(page.getByText('Agendamento cancelado.')).toBeVisible();
  expect(await db.outbox.count({ where: { kind: 'refund' } })).toBe(1);
  expect(await db.outbox.count({ where: { kind: 'email.canceled' } })).toBe(1);
});

test('marks a no-show without refund', async ({ page }) => {
  const { id } = await newBooking(-2);
  await enter(page);
  await page.goto(`/admin/agendamento/${id}`);
  await page.getByRole('button', { name: /Não compareceu/ }).click();
  await expect(page.getByText('Marcação salva.')).toBeVisible();
  await expect(page.getByRole('button', { name: /Não compareceu/ })).toHaveCount(0);
  expect(await db.outbox.count()).toBe(0);
});

test('highlights what needs attention and lets it be resolved', async ({ page }) => {
  await db.alert.create({ data: { dedupeKey: 'x', kind: 'payment.mismatch', details: { providerId: '987' } } });
  await enter(page);
  await expect(page.getByText(/valor ou moeda diferente.*Pagamento nº 987/)).toBeVisible();
  await expectAccessible(page);
  await page.getByRole('button', { name: 'Marcar como resolvido' }).click();
  await expect(page.getByText('Precisa da sua atenção')).toHaveCount(0);
});

test('captures the panel for review', async ({ page }) => {
  await newBooking(-1);
  await newBooking(3);
  await page.setViewportSize({ width: 900, height: 700 });
  await enter(page);
  await expect(heading(page)).toHaveText('Agenda');
  await page.screenshot({ path: 'test-results/telas/5-painel-agenda.png', fullPage: true });
});
