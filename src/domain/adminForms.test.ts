import { describe, expect, it } from 'vitest';
import { parseLocal, parsePrice, parseService, parseShifts, parseTimeOff } from './adminForms';

describe('parsePrice', () => {
  it.each([['80', 8000], ['80,00', 8000], ['80,5', 8050], ['1.234,56', 123456], ['R$ 80,00', 8000], ['0,01', 1]])('reads "%s"', (text, cents) => {
    expect(parsePrice(text)).toBe(cents);
  });
  it.each(['', '0', '-80', '80.00', '80,001', 'abc', '1,2,3', '1e5', '100000', '12.34,00'])('refuses "%s"', (text) => {
    expect(parsePrice(text)).toBeNull();
  });
});

const form = (fields: Record<string, string | string[]>) => {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) for (const v of [value].flat()) data.append(key, v);
  return data;
};

describe('parseService', () => {
  const valid = { name: ' Corte ', description: 'Com lavagem', categoryId: '1', durationMin: '45', price: '80,00', active: 'on' };
  it('reads a complete form', () => {
    expect(parseService(form(valid))).toEqual({
      ok: true,
      value: { name: 'Corte', description: 'Com lavagem', categoryId: 1, durationMin: 45, priceCents: 8000, active: true },
    });
  });
  it('reads an unchecked box as inactive', () => {
    const { name, description, categoryId, durationMin, price } = valid;
    expect(parseService(form({ name, description, categoryId, durationMin, price }))).toMatchObject({ ok: true, value: { active: false } });
  });
  it.each([
    ['name', ''], ['name', 'a'.repeat(101)], ['durationMin', '20'], ['durationMin', '0'], ['durationMin', '495'],
    ['durationMin', 'x'], ['price', '0'], ['categoryId', 'x'], ['description', 'a'.repeat(1001)],
  ])('refuses %s = "%s"', (field, value) => {
    expect(parseService(form({ ...valid, [field]: value }))).toMatchObject({ ok: false, errors: [expect.any(String)] });
  });
});

describe('parseShifts', () => {
  const day = (weekday: number, ...times: string[]) =>
    Object.fromEntries(['a-inicio', 'a-fim', 'b-inicio', 'b-fim'].map((k, i) => [`${weekday}-${k}`, times[i] ?? '']));
  it('reads two intervals and ignores empty days', () => {
    expect(parseShifts(form({ ...day(1, '09:00', '12:00', '13:00', '18:00'), ...day(2) }))).toEqual({
      ok: true,
      value: [
        { weekday: 1, startMin: 540, endMin: 720 },
        { weekday: 1, startMin: 780, endMin: 1080 },
      ],
    });
  });
  it('accepts intervals that only touch', () => {
    expect(parseShifts(form(day(1, '09:00', '12:00', '12:00', '18:00')))).toMatchObject({ ok: true });
  });
  it.each([
    ['only the start', ['09:00']], ['end before start', ['12:00', '09:00']], ['empty interval', ['09:00', '09:00']],
    ['off the grid', ['09:10', '12:00']], ['overlap', ['09:00', '12:00', '11:00', '18:00']], ['invalid', ['25:00', '26:00']],
  ])('refuses %s', (_name, times) => {
    expect(parseShifts(form(day(3, ...times)))).toMatchObject({ ok: false, errors: [expect.stringContaining('quarta')] });
  });
});

describe('parseLocal', () => {
  it('reads Sao Paulo time', () => expect(parseLocal('2026-12-07T10:00')?.toISOString()).toBe('2026-12-07T13:00:00.000Z'));
  it.each(['', '2026-12-07', '2026-02-30T10:00', '2026-12-07T10:00Z', 'x'])('refuses "%s"', (text) => expect(parseLocal(text)).toBeNull());
});

describe('parseTimeOff', () => {
  const now = new Date('2026-12-01T13:00:00Z');
  const valid = { professionalId: '1', startsAt: '2026-12-07T10:00', endsAt: '2026-12-07T12:00', reason: 'Médico' };
  it('reads a complete form', () => {
    expect(parseTimeOff(form(valid), now)).toMatchObject({ ok: true, value: { professionalId: 1, reason: 'Médico' } });
  });
  it.each([
    ['endsAt', '2026-12-07T10:00'], ['endsAt', '2026-12-07T09:00'], ['startsAt', ''], ['professionalId', ''],
    ['endsAt', '2028-12-07T10:00'], ['reason', 'a'.repeat(201)],
  ])('refuses %s = "%s"', (field, value) => {
    expect(parseTimeOff(form({ ...valid, [field]: value }), now)).toMatchObject({ ok: false });
  });
  it('refuses a period that is already over', () => {
    expect(parseTimeOff(form(valid), new Date('2026-12-08T13:00:00Z'))).toMatchObject({ ok: false });
  });
});
