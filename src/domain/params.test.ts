import { describe, expect, it } from 'vitest';
import { clampDate, parseId, parseInstant, parseProfessional } from './params';

describe('parseId', () => {
  it('accepts a positive integer', () => expect(parseId('12')).toBe(12));
  it.each(['', '0', '-1', '1.5', '1e3', ' 1', 'abc', '2147483648', null, undefined, ['1', '2']])('refuses %j', (value) => {
    expect(parseId(value)).toBeNull();
  });
});

describe('parseProfessional', () => {
  it('reads "qualquer" as any professional', () => expect(parseProfessional('qualquer')).toBeNull());
  it('reads an id', () => expect(parseProfessional('3')).toBe(3));
  it('returns undefined when invalid', () => expect(parseProfessional('1 OR 1=1')).toBeUndefined());
});

describe('parseInstant', () => {
  it('accepts a full UTC instant', () => {
    expect(parseInstant('2026-12-07T13:00:00.000Z')?.toISOString()).toBe('2026-12-07T13:00:00.000Z');
  });
  it.each(['', '2026-12-07', '2026-12-07T13:00', 'amanhã', '2026-02-30T13:00:00.000Z', null])('refuses %j', (value) => {
    expect(parseInstant(value)).toBeNull();
  });
});

describe('clampDate', () => {
  const now = new Date('2026-12-02T01:00:00Z'); // ainda 01/12 em São Paulo
  it('defaults to today in Sao Paulo', () => expect(clampDate(undefined, now)).toBe('2026-12-01'));
  it('keeps a date inside the window', () => expect(clampDate('2026-12-20', now)).toBe('2026-12-20'));
  it('moves the past to today', () => expect(clampDate('2020-01-01', now)).toBe('2026-12-01'));
  it('moves beyond 60 days to the last day', () => expect(clampDate('2030-01-01', now)).toBe('2027-01-30'));
  it('falls back to today when invalid', () => expect(clampDate('2026-99-99', now)).toBe('2026-12-01'));
});
