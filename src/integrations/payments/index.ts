import { parseEnv } from '@/env';
import { FakeGateway } from './fake';
import { MercadoPagoGateway } from './mercadopago';
import type { PaymentGateway } from './types';

const globalForFake = globalThis as unknown as { fakeGateway?: FakeGateway };

/** null quando o pagamento é real: o simulador não existe nesse modo. */
export function getFakeGateway(): FakeGateway | null {
  const env = parseEnv(process.env);
  return env.PAYMENTS_MODE === 'fake' ? (globalForFake.fakeGateway ??= new FakeGateway(env.APP_URL)) : null;
}

export function getGateway(): PaymentGateway {
  return getFakeGateway() ?? new MercadoPagoGateway(parseEnv(process.env).MP_ACCESS_TOKEN!);
}
