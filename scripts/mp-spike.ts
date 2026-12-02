/**
 * Tarefa 3: prova do Mercado Pago, só com credenciais de TESTE.
 *   npx tsx --env-file=.env scripts/mp-spike.ts create            cria 3 preferências e mostra os links
 *   npx tsx --env-file=.env scripts/mp-spike.ts status <ref>      lista os pagamentos de uma referência
 *   npx tsx --env-file=.env scripts/mp-spike.ts refund <id>       reembolsa duas vezes com a mesma chave
 * Nunca imprime o token nem dados do pagador.
 */
const token = process.env.MP_ACCESS_TOKEN?.trim();
if (!token) {
  console.error('MP_ACCESS_TOKEN vazio no .env. Preencha com a credencial de TESTE.');
  process.exit(1);
}

type Json = Record<string, unknown>;

async function call(method: string, path: string, body?: Json, idempotencyKey?: string) {
  const response = await fetch(`https://api.mercadopago.com${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${token}`,
      'Content-Type': 'application/json',
      ...(idempotencyKey ? { 'X-Idempotency-Key': idempotencyKey } : {}),
    },
    body: body ? JSON.stringify(body) : undefined,
    signal: AbortSignal.timeout(20_000),
  });
  return { status: response.status, data: (await response.json().catch(() => ({}))) as Json };
}

// Trava de segurança: tokens de produção e de conta de teste podem ter o mesmo prefixo.
async function assertTestAccount() {
  const { status, data } = await call('GET', '/users/me');
  const tags = Array.isArray(data.tags) ? data.tags : [];
  if (status !== 200) throw new Error(`Credencial recusada (HTTP ${status})`);
  if (!token!.startsWith('TEST-') && !tags.includes('test_user')) {
    throw new Error('A credencial não parece ser de teste. Nada foi feito.');
  }
}

async function create() {
  for (const { name, minutes, binary } of [
    { name: 'pix30-binario', minutes: 30, binary: true },
    { name: 'pix30-normal', minutes: 30, binary: false },
    { name: 'pix29-normal', minutes: 29, binary: false },
  ]) {
    const reference = `spike-${name}-${Date.now()}`;
    const { status, data } = await call('POST', '/checkout/preferences', {
      items: [{ id: 'teste', title: 'Teste de agendamento', quantity: 1, currency_id: 'BRL', unit_price: 10 }],
      external_reference: reference,
      binary_mode: binary,
      date_of_expiration: new Date(Date.now() + minutes * 60_000).toISOString(),
      payment_methods: { excluded_payment_types: [{ id: 'ticket' }], installments: 1 },
    });
    console.log({ name, status, reference, link: data.sandbox_init_point, outro: data.init_point, erro: data.message });
  }
}

async function showStatus(reference: string) {
  const { status, data } = await call('GET', `/v1/payments/search?external_reference=${encodeURIComponent(reference)}`);
  const payments = Array.isArray(data.results) ? (data.results as Json[]) : [];
  console.log('HTTP', status, payments.length, 'pagamento(s)');
  for (const p of payments) {
    console.log({ id: p.id, tipo: p.payment_type_id, meio: p.payment_method_id, estado: p.status, detalhe: p.status_detail, expira: p.date_of_expiration });
  }
}

async function refund(id: string) {
  if (!/^\d+$/.test(id)) throw new Error('Informe o número do pagamento');
  for (const attempt of [1, 2]) {
    const { status, data } = await call('POST', `/v1/payments/${id}/refunds`, {}, `spike-refund-${id}`);
    console.log({ attempt, status, refundId: data.id, estado: data.status, erro: data.message });
  }
}

const [command, argument] = process.argv.slice(2);
await assertTestAccount();
if (command === 'create') await create();
else if (command === 'status' && argument) await showStatus(argument);
else if (command === 'refund' && argument) await refund(argument);
else console.error('Use: create | status <referência> | refund <id>');

export {};
