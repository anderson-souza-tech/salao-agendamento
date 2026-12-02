import { DateTime } from 'luxon';
import { describe, expect, it } from 'vitest';
import { availableSlots, blocksFor, pickProfessional, type DayInput } from './availability';

const at = (iso: string) => DateTime.fromISO(iso, { zone: 'America/Sao_Paulo' }).toJSDate();
const local = (d: Date) => DateTime.fromJSDate(d, { zone: 'America/Sao_Paulo' }).toFormat('HH:mm');
const MON = '2026-12-07';
const base: DayInput = {
  date: MON,
  durationMin: 60,
  shifts: [{ weekday: 1, startMin: 9 * 60, endMin: 12 * 60 }],
  busy: [],
  now: at('2026-12-01T10:00'),
};
const slots = (over: Partial<DayInput> = {}) => availableSlots({ ...base, ...over }).map(local);

describe('availableSlots', () => {
  it('offers every 15 minutes while the whole service fits the shift', () => {
    expect(slots()).toEqual(['09:00', '09:15', '09:30', '09:45', '10:00', '10:15', '10:30', '10:45', '11:00']);
  });
  it('offers the single slot when the service fills the shift exactly', () => {
    expect(slots({ durationMin: 180 })).toEqual(['09:00']);
  });
  it('offers nothing when the service is longer than the shift', () => {
    expect(slots({ durationMin: 195 })).toEqual([]);
  });
  it('offers nothing on a weekday without a shift', () => {
    expect(slots({ date: '2026-12-08' })).toEqual([]);
  });
  it('never crosses the gap between two shifts', () => {
    const shifts = [
      { weekday: 1, startMin: 540, endMin: 600 },
      { weekday: 1, startMin: 660, endMin: 720 },
    ];
    expect(slots({ shifts })).toEqual(['09:00', '11:00']);
  });
  it('keeps slots that only touch a busy interval at its edges', () => {
    const busy = [{ start: at(`${MON}T10:00`), end: at(`${MON}T11:00`) }];
    expect(slots({ busy })).toEqual(['09:00', '11:00']);
  });
  it('removes slots that contain a shorter busy interval', () => {
    const busy = [{ start: at(`${MON}T10:15`), end: at(`${MON}T10:30`) }];
    expect(slots({ busy })).toEqual(['09:00', '09:15', '10:30', '10:45', '11:00']);
  });
  it('accepts exactly 2 hours of notice and refuses less', () => {
    const now = at(`${MON}T07:30`);
    expect(slots({ now })[0]).toBe('09:30');
    expect(slots({ now: new Date(now.getTime() + 1) })[0]).toBe('09:45');
  });
  it('accepts exactly 60 days ahead and refuses more', () => {
    const now = new Date(at(`${MON}T10:00`).getTime() - 60 * 86_400_000);
    expect(slots({ now }).at(-1)).toBe('10:00');
  });
  it('uses Sao Paulo time whatever the server zone', () => {
    expect(availableSlots(base)[0]?.toISOString()).toBe('2026-12-07T12:00:00.000Z');
  });
  it('treats Sunday as weekday 0', () => {
    const shifts = [{ weekday: 0, startMin: 540, endMin: 600 }];
    expect(slots({ date: '2026-12-06', shifts })).toEqual(['09:00']);
  });
  it('refuses an invalid date', () => {
    expect(() => slots({ date: '2026-02-30' })).toThrow(/data/i);
  });
});

describe('blocksFor', () => {
  it('lists each 15-minute block in order, without the end', () => {
    expect(blocksFor(at(`${MON}T09:00`), 45).map(local)).toEqual(['09:00', '09:15', '09:30']);
  });
  it.each([0, -15, 20, 1.5])('refuses a duration of %s minutes', (minutes) => {
    expect(() => blocksFor(at(`${MON}T09:00`), minutes)).toThrow(/duração/i);
  });
  it('refuses a start off the 15-minute grid', () => {
    expect(() => blocksFor(at(`${MON}T09:07`), 30)).toThrow(/início/i);
  });
});

describe('pickProfessional', () => {
  it('picks who has fewer bookings that day', () => {
    expect(pickProfessional([{ id: 1, bookings: 3 }, { id: 2, bookings: 1 }])).toBe(2);
  });
  it('breaks a tie by the lowest id', () => {
    expect(pickProfessional([{ id: 9, bookings: 1 }, { id: 4, bookings: 1 }])).toBe(4);
  });
  it('returns null when nobody is free', () => {
    expect(pickProfessional([])).toBeNull();
  });
});
