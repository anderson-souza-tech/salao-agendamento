import { DateTime } from 'luxon';
import { ZONE } from './domain/availability';

const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
// Hífen que não quebra: evita "terça-" em uma linha e "feira" na outra.
const keepTogether = (text: string) => text.replace('-feira', '‑feira');
const inZone = (date: Date) => DateTime.fromJSDate(date, { zone: ZONE }).setLocale('pt-BR');

export const money = (cents: number) => currency.format(cents / 100);
export const time = (date: Date) => inZone(date).toFormat('HH:mm');
export const longDate = (date: Date) => keepTogether(inZone(date).toFormat("cccc, d 'de' LLLL"));

export function duration(minutes: number): string {
  const hours = Math.floor(minutes / 60);
  const rest = minutes % 60;
  if (hours === 0) return `${rest} min`;
  return rest === 0 ? `${hours}h` : `${hours}h${String(rest).padStart(2, '0')}`;
}

export function dayLabel(isoDate: string) {
  const day = DateTime.fromISO(isoDate, { zone: ZONE }).setLocale('pt-BR');
  return { weekday: day.toFormat('ccc').replace('.', ''), day: day.toFormat('dd/LL'), long: keepTogether(day.toFormat("cccc, d 'de' LLLL")) };
}
export const isoDay = (date: Date) => inZone(date).toISODate()!;
