import { createHmac } from 'node:crypto';
import { beforeEach, describe, expect, it } from 'vitest';
import { FakeGateway } from './fake';
import { MercadoPagoGateway } from './mercadopago';
import type { PaymentGateway } from './types';
import { verifySignature } from './signature';

const checkout = {
  paymentId: '11111111-1111-4111-8111-111111111111',
  title: 'Corte',
  amountCents: 8010,
  expiresAt: new Date('2026-12-07T13:30:00Z'),
  returnUrl: 'https://salao.example/reserva/abc',
  notificationUrl: 'https://salao.example/api/webhooks/mercadopago',
};

type Call = { method: string; url: string; headers: Record<string, string>; body: Record<string, unknown> };

/** API do Mercado Pago de mentira: guarda as chamadas e responde no formato documentado. */
function stubApi() {
  const calls: Call[] = [];
  const state = {
    payment: null as Record<string, unknown> | null,
    status: 200,
    refunds: new Map<string, number>(),
    initPoint: 'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=pref-1',
  };
  const fetchStub = async (url: string | URL | Request, init?: RequestInit) => {
    const call = {
      method: init?.method ?? 'GET',
      url: String(url),
      headers: init?.headers as Record<string, string>,
      body: init?.body ? JSON.parse(String(init.body)) : {},
    };
    calls.push(call);
    const reply = (data: unknown, status = state.status) => new Response(JSON.stringify(data), { status });
    if (call.url.endsWith('/checkout/preferences')) return reply({ id: 'pref-1', init_point: state.initPoint }, 201);
    if (call.url.endsWith('/refunds')) {
      const key = call.headers['X-Idempotency-Key']!;
      state.refunds.set(key, state.refunds.get(key) ?? state.refunds.size + 1);
      return reply({ id: state.refunds.get(key), status: 'approved' }, 201);
    }
    if (call.url.includes('/payments/search?')) return reply({ results: state.payment ? [state.payment] : [] });
    return state.payment ? reply(state.payment) : reply({ message: 'not found' }, 404);
  };
  return { calls, state, fetchStub: fetchStub as typeof fetch };
}

const suites: [string, () => { gateway: PaymentGateway; approve: (id: string, cents: number) => void }][] = [
  ['fake', () => {
    const gateway = new FakeGateway();
    return { gateway, approve: (id, cents) => gateway.put({ providerId: id, reference: checkout.paymentId, status: 'approved', amountCents: cents, currency: 'BRL' }) };
  }],
  ['Mercado Pago', () => {
    const { state, fetchStub } = stubApi();
    return {
      gateway: new MercadoPagoGateway('token', fetchStub),
      approve: (id, cents) => {
        state.payment = { id: Number(id), status: 'approved', external_reference: checkout.paymentId, transaction_amount: cents / 100, currency_id: 'BRL', transaction_amount_refunded: 0 };
      },
    };
  }],
];

describe.each(suites)('PaymentGateway contract: %s', (_name, create) => {
  let gateway: PaymentGateway, approve: (id: string, cents: number) => void;
  beforeEach(() => ({ gateway, approve } = create()));

  it('creates a checkout with an address to pay', async () => {
    const created = await gateway.createCheckout(checkout);
    expect(created.preferenceId).toBeTruthy();
    expect(created.url).toMatch(/^https?:\/\//);
  });
  it('returns null for an unknown payment', async () => {
    expect(await gateway.getPayment('999')).toBeNull();
  });
  it('reads an approved payment with exact cents', async () => {
    approve('123', 8010);
    expect(await gateway.getPayment('123')).toEqual({ providerId: '123', reference: checkout.paymentId, status: 'approved', amountCents: 8010, currency: 'BRL' });
  });
  it('finds the payments of a reference', async () => {
    expect(await gateway.findByReference(checkout.paymentId)).toEqual([]);
    approve('123', 8010);
    expect(await gateway.findByReference(checkout.paymentId)).toMatchObject([{ providerId: '123', status: 'approved', amountCents: 8010 }]);
  });
  it('refunds once when the same key is repeated', async () => {
    approve('123', 8010);
    const first = await gateway.refund('123', 'chave');
    expect(await gateway.refund('123', 'chave')).toEqual(first);
  });
});

describe('MercadoPagoGateway', () => {
  let api: ReturnType<typeof stubApi>, gateway: MercadoPagoGateway;
  beforeEach(() => {
    api = stubApi();
    gateway = new MercadoPagoGateway('segredo', api.fetchStub);
  });

  it('sends price, reference, expiration, single installment and no boleto', async () => {
    await gateway.createCheckout(checkout);
    expect(api.calls[0]).toMatchObject({
      method: 'POST',
      headers: { Authorization: 'Bearer segredo', 'X-Idempotency-Key': checkout.paymentId },
      body: {
        items: [{ quantity: 1, currency_id: 'BRL', unit_price: 80.1 }],
        external_reference: checkout.paymentId,
        binary_mode: true,
        date_of_expiration: '2026-12-07T10:30:00.000-03:00',
        notification_url: checkout.notificationUrl,
        payment_methods: { excluded_payment_types: [{ id: 'ticket' }], installments: 1 },
        back_urls: { success: checkout.returnUrl, pending: checkout.returnUrl, failure: checkout.returnUrl },
        auto_return: 'approved',
      },
    });
  });
  it.each([
    'https://www.mercadopago.com.br/checkout/v1/redirect?pref_id=1',
    'https://sandbox.mercadopago.com.br/checkout/v1/redirect?pref_id=1',
    'https://www.mercadopago.com/checkout/v1/redirect?pref_id=1',
  ])('accepts the checkout address %s', async (address) => {
    api.state.initPoint = address;
    expect((await gateway.createCheckout(checkout)).url).toBe(address);
  });
  it.each([
    'http://www.mercadopago.com.br/checkout',
    'javascript:alert(1)',
    'https://mercadopago.com.br.golpe.example/checkout',
    'https://golpe.example/www.mercadopago.com.br',
    'https://user@golpe.example',
  ])('refuses the checkout address %s', async (address) => {
    api.state.initPoint = address;
    await expect(gateway.createCheckout(checkout)).rejects.toThrow();
  });
  it('omits automatic return and notification on a local address', async () => {
    await gateway.createCheckout({ ...checkout, returnUrl: 'http://localhost:3000/r', notificationUrl: 'http://localhost:3000/w' });
    expect(api.calls[0]?.body).not.toHaveProperty('auto_return');
    expect(api.calls[0]?.body).not.toHaveProperty('notification_url');
  });
  it.each([
    ['approved', 0, 'approved'], ['approved', 80, 'refunded'], ['refunded', 80, 'refunded'], ['charged_back', 0, 'refunded'],
    ['rejected', 0, 'rejected'], ['cancelled', 0, 'rejected'], ['pending', 0, 'pending'], ['in_process', 0, 'pending'],
    ['in_mediation', 0, 'pending'], ['estado_novo', 0, 'pending'],
  ])('maps %s (refunded %s) to %s', async (status, refunded, expected) => {
    api.state.payment = { id: 1, status, external_reference: 'x', transaction_amount: 80, currency_id: 'BRL', transaction_amount_refunded: refunded };
    expect((await gateway.getPayment('1'))?.status).toBe(expected);
  });
  it.each(['../users/me', '1/refunds', 'abc', ''])('refuses the forged id "%s" without calling the API', async (id) => {
    await expect(gateway.getPayment(id)).rejects.toThrow();
    expect(api.calls).toHaveLength(0);
  });
  it('fails on a server error instead of reporting "not found"', async () => {
    api.state.payment = { message: 'erro' };
    api.state.status = 500;
    await expect(gateway.getPayment('1')).rejects.toThrow(/500/);
  });
  it('never leaks the token in an error', async () => {
    api.state.payment = { message: 'segredo' };
    api.state.status = 401;
    await expect(gateway.getPayment('1')).rejects.toThrow(/^(?!.*segredo)/s);
  });
});

describe('verifySignature', () => {
  const now = new Date('2026-12-07T13:00:00Z');
  const seconds = now.getTime() / 1000;
  const sign = (ts: number, id = '123', request = 'req-1', secret = 'chave') =>
    `ts=${ts},v1=${createHmac('sha256', secret).update(`id:${id};request-id:${request};ts:${ts};`).digest('hex')}`;
  const check = (over: Partial<Parameters<typeof verifySignature>[0]> = {}) =>
    verifySignature({ signature: sign(seconds), requestId: 'req-1', dataId: '123', secret: 'chave', now, ...over });

  it('accepts a valid signature', () => expect(check()).toBe(true));
  it('accepts a timestamp in milliseconds', () => expect(check({ signature: sign(now.getTime()) })).toBe(true));
  it('refuses another secret', () => expect(check({ signature: sign(seconds, '123', 'req-1', 'outra') })).toBe(false));
  it('refuses another payment id', () => expect(check({ dataId: '124' })).toBe(false));
  it('refuses another request id', () => expect(check({ requestId: 'req-2' })).toBe(false));
  it.each([null, '', 'lixo', 'ts=1', 'v1=abc'])('refuses the header %j', (signature) => expect(check({ signature })).toBe(false));
  it('accepts up to 10 minutes of difference', () => {
    expect(check({ signature: sign(seconds - 600) })).toBe(true);
    expect(check({ signature: sign(seconds - 601) })).toBe(false);
    expect(check({ signature: sign(seconds + 601) })).toBe(false);
  });
  it('refuses an old signature with a fresh timestamp in front', () => {
    const old = seconds - 3600;
    expect(check({ signature: `ts=${seconds},${sign(old)}` })).toBe(false);
    expect(check({ signature: `${sign(old)},ts=${seconds}` })).toBe(false);
  });
  it('refuses a repeated timestamp even when both are equal', () => {
    expect(check({ signature: `ts=${seconds},${sign(seconds)}` })).toBe(false);
  });
  it('refuses when id or request id is missing, even if signed that way', () => {
    const bare = `ts=${seconds},v1=${createHmac('sha256', 'chave').update(`ts:${seconds};`).digest('hex')}`;
    expect(check({ signature: bare, dataId: null, requestId: null })).toBe(false);
  });
  it('refuses everything when the secret is empty', () => {
    expect(check({ secret: '', signature: sign(seconds, '123', 'req-1', '') })).toBe(false);
  });
});

describe('FakeGateway', () => {
  it('only exists on a local address', async () => {
    expect(() => new FakeGateway('https://salao.example')).toThrow(/local/);
  });
});
