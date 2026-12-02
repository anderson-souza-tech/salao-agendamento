import { expect, expectAccessible, expectNoSideScroll, openNextWeek, slots, test } from './helpers';

const heading = 'h1';

for (const path of ['/', '/admin/login', '/privacidade', '/politica', '/nao-existe']) {
  test(`${path} sends the security headers`, async ({ request }) => {
    const headers = (await request.get(path)).headers();
    const csp = headers['content-security-policy'] ?? '';
    expect(csp).toMatch(/script-src 'self' 'nonce-[\w+/=-]{20,}' 'strict-dynamic'/);
    expect(csp.match(/script-src[^;]*/)?.[0]).not.toMatch(/unsafe-inline|unsafe-eval/);
    for (const rule of ["default-src 'self'", "object-src 'none'", "base-uri 'none'", "frame-ancestors 'none'"]) expect(csp).toContain(rule);
    expect(headers['x-content-type-options']).toBe('nosniff');
    expect(headers['x-frame-options']).toBe('DENY');
    expect(headers['referrer-policy']).toBe('same-origin');
    expect(headers['permissions-policy']).toContain('camera=()');
    expect(headers['x-powered-by']).toBeUndefined();
  });
}

test('each response has its own nonce', async ({ request }) => {
  const nonce = async () => /nonce-([^']+)/.exec((await request.get('/')).headers()['content-security-policy']!)![1];
  expect(await nonce()).not.toBe(await nonce());
});

test('an injected script does not run', async ({ browser }) => {
  // Página própria: o bloqueio aparece no console, e aqui isso é o esperado.
  const page = await (await browser.newContext({ baseURL: 'http://localhost:3200' })).newPage();
  await page.goto('/');
  const ran = await page.evaluate(
    () =>
      new Promise<boolean>((done) => {
        document.addEventListener('securitypolicyviolation', () => done(false));
        document.body.insertAdjacentHTML('beforeend', '<img src="data:," onerror="window.invaded = true">');
        setTimeout(() => done('invaded' in window), 1500);
      }),
  );
  expect(ran).toBe(false);
});

for (const path of ['/privacidade', '/politica', '/nao-existe', '/admin/login']) {
  test(`${path} is accessible on a small phone`, async ({ page }) => {
    await page.goto(path);
    await expect(page.locator(heading)).toBeVisible();
    await expectAccessible(page);
    await expectNoSideScroll(page);
  });
}

test('books from start to finish using only the keyboard', async ({ page }) => {
  const tabTo = async (name: RegExp) => {
    for (let i = 0; i < 60; i++) {
      await page.keyboard.press('Tab');
      const label = await page.evaluate(() => {
        const el = document.activeElement as HTMLInputElement | null;
        return el?.labels?.[0]?.textContent ?? el?.textContent ?? '';
      });
      if (name.test(label.trim())) return;
    }
    throw new Error(`Não alcançou ${name} com Tab`);
  };
  await page.goto('/');
  await tabTo(/^Corte/);
  await page.keyboard.press('Enter');
  await expect(page.locator(heading)).toHaveText('Corte');
  await tabTo(/^Próximos dias/);
  await page.keyboard.press('Enter');
  await expect(page.getByRole('link', { name: 'Dias anteriores' })).toBeVisible();
  await tabTo(/^\d{2}:\d{2}$/);
  await page.keyboard.press('Enter');
  await expect(page.locator(heading)).toHaveText('Confira e informe seus dados');
  await tabTo(/^Nome/);
  await page.keyboard.type('Maria da Silva');
  await tabTo(/^Celular/);
  await page.keyboard.type('11999990000');
  await tabTo(/^E-mail/);
  await page.keyboard.type('maria@example.com');
  await tabTo(/aceito a política/);
  await page.keyboard.press('Space');
  await tabTo(/^Reservar e pagar/);
  await page.keyboard.press('Enter');
  await expect(page.locator(heading)).toHaveText('Simulador de pagamento');
  await tabTo(/^Aprovar$/);
  await page.keyboard.press('Enter');
  await expect(page.locator(heading)).toHaveText('Agendamento confirmado', { timeout: 15_000 });
});

test('one person cannot hold the whole agenda', async ({ page }) => {
  for (let i = 0; i < 6; i++) {
    await openNextWeek(page, 'Manicure');
    await slots(page).first().click();
    await page.getByLabel('Nome completo').fill('Maria');
    await page.getByLabel('Celular com DDD').fill('11999990000');
    await page.getByLabel('E-mail').fill('maria@example.com');
    await page.getByLabel(/aceito a política/).check();
    await page.getByRole('button', { name: 'Reservar e pagar' }).click();
    if (i < 5) await expect(page.locator(heading)).toHaveText('Simulador de pagamento');
  }
  await expect(page.getByText('Muitas tentativas em pouco tempo')).toBeVisible();
});

test('the footer leads to the policies', async ({ page }) => {
  await page.goto('/');
  const footer = page.getByRole('contentinfo');
  await expect(footer.getByRole('link', { name: 'Privacidade' })).toHaveAttribute('href', '/privacidade');
  await expect(footer.getByRole('link', { name: 'Política de cancelamento' })).toHaveAttribute('href', '/politica');
});
