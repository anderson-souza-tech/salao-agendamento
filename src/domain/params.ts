import { DateTime } from 'luxon';
import { ZONE } from './availability';

/** Leitura segura do que chega pelo endereço ou por formulário. */

const MAX_INT = 2_147_483_647; // limite da coluna no MySQL
export const ANY_PROFESSIONAL = 'qualquer';

export function parseId(value: unknown): number | null {
  if (typeof value !== 'string' || !/^[1-9]\d{0,9}$/.test(value)) return null;
  const id = Number(value);
  return id <= MAX_INT ? id : null;
}

/** null = qualquer profissional; undefined = valor inválido. */
export function parseProfessional(value: unknown): number | null | undefined {
  return value === ANY_PROFESSIONAL ? null : (parseId(value) ?? undefined);
}

export function parseInstant(value: unknown): Date | null {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(value)) return null;
  const instant = DateTime.fromISO(value, { zone: 'utc' });
  return instant.isValid ? instant.toJSDate() : null;
}

/** Mantém a data entre hoje e 60 dias à frente, no fuso do salão. */
export function clampDate(value: unknown, now: Date): string {
  const today = DateTime.fromJSDate(now, { zone: ZONE }).startOf('day');
  const last = today.plus({ days: 60 });
  const asked = typeof value === 'string' ? DateTime.fromISO(value, { zone: ZONE }).startOf('day') : today;
  if (!asked.isValid || asked < today) return today.toISODate()!;
  return (asked > last ? last : asked).toISODate()!;
}
