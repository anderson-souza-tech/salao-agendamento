import AxeBuilder from '@axe-core/playwright';
import { expect, test as base, type Page } from '@playwright/test';
import { TEST_URL } from '../playwright.config';
import { createDb } from '../src/db';

const db = createDb(TEST_URL);

/** Cada teste começa com a agenda vazia. */
async function clearBookings() {
  await db.$transaction([
    db.rateCounter.deleteMany(),
    db.alert.deleteMany(),
    db.outbox.deleteMany(),
    db.paymentEvent.deleteMany(),
    db.manageToken.deleteMany(),
    db.payment.deleteMany(),
    db.bookingBlock.deleteMany(),
    db.booking.deleteMany(),
    db.timeOff.deleteMany(),
  ]);
}

/** Falha se a página registrar erro no console ou exceção. */
export const test = base.extend<{ cleanConsole: void }>({
  cleanConsole: [
    async ({ page }, run) => {
      await clearBookings();
      const problems: string[] = [];
      page.on('pageerror', (error) => problems.push(error.message));
      page.on('console', (message) => {
        // 404 esperado nos testes de página inexistente.
        if (message.type() === 'error' && !message.text().includes('404')) problems.push(message.text());
      });
      await run();
      expect(problems).toEqual([]);
    },
    { auto: true },
  ],
});

export { expect };

export async function expectAccessible(page: Page) {
  const { violations } = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa']).analyze();
  expect(violations.map((v) => `${v.id}: ${v.nodes[0]?.html}`)).toEqual([]);
}

export async function expectNoSideScroll(page: Page) {
  const extra = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(extra).toBe(0);
}

export const slots = (page: Page) => page.getByRole('region', { name: /horários/i }).getByRole('link');

/** Abre a agenda da semana seguinte, sempre fora da antecedência mínima. */
export async function openNextWeek(page: Page, service: string, professional?: string) {
  await page.goto('/');
  await page.getByRole('link', { name: new RegExp(`^${service}`) }).click();
  await expect(page.getByRole('heading', { level: 1, name: service })).toBeVisible();
  if (professional) {
    await page.getByRole('link', { name: professional }).click();
    await expect(page.getByRole('link', { name: professional })).toHaveAttribute('aria-current', 'true');
  }
  await page.getByRole('link', { name: 'Próximos dias' }).click();
  await expect(page.getByRole('link', { name: 'Dias anteriores' })).toBeVisible();
}

export async function fillCustomer(page: Page) {
  await page.getByLabel('Nome completo').fill('Maria da Silva');
  await page.getByLabel('Celular com DDD').fill('(11) 99999-0000');
  await page.getByLabel('E-mail').fill('maria@example.com');
  await page.getByLabel(/aceito a política/).check();
}
