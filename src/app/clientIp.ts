import { headers } from 'next/headers';

/** O último endereço é o acrescentado pelo servidor à nossa frente; os anteriores o visitante pode inventar. */
export async function clientIp(): Promise<string> {
  const forwarded = (await headers()).get('x-forwarded-for') ?? '';
  return (forwarded.split(',').at(-1)?.trim() || 'desconhecido').slice(0, 64);
}
