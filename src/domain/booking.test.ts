import { describe, expect, it } from 'vitest';
import { assertTransition, canTransition, customerRights, isManageLinkValid, isRefundable, STATUSES, type Status } from './booking';

const ALLOWED: [Status, Status][] = [
  ['RESERVED', 'CONFIRMED'],
  ['RESERVED', 'EXPIRED'],
  ['EXPIRED', 'CONFIRMED'],
  ['CONFIRMED', 'COMPLETED'],
  ['CONFIRMED', 'NO_SHOW'],
  ['CONFIRMED', 'CANCELED'],
];
const ALL = STATUSES.flatMap((from) => STATUSES.map((to) => [from, to] as [Status, Status]));

describe('booking transitions', () => {
  it.each(ALL)('%s -> %s follows the spec', (from, to) => {
    expect(canTransition(from, to)).toBe(ALLOWED.some(([f, t]) => f === from && t === to));
  });
  it('refuses an invalid transition with both states in the message', () => {
    expect(() => assertTransition('CANCELED', 'CONFIRMED')).toThrow(/CANCELED.*CONFIRMED/);
  });
  it('accepts a valid transition', () => {
    expect(() => assertTransition('RESERVED', 'CONFIRMED')).not.toThrow();
  });
});

describe('isRefundable', () => {
  const start = new Date('2026-12-10T13:00:00Z');
  const before = (ms: number) => new Date(start.getTime() - ms);
  const DAY = 24 * 60 * 60 * 1000;

  it('accepts exactly 24h00min00s', () => expect(isRefundable(start, before(DAY))).toBe(true));
  it('refuses 23h59min59s', () => expect(isRefundable(start, before(DAY - 1000))).toBe(false));
  it('refuses one millisecond less than 24h', () => expect(isRefundable(start, before(DAY - 1))).toBe(false));
  it('refuses after the start', () => expect(isRefundable(start, before(-1))).toBe(false));
});

describe('customerRights', () => {
  const startsAt = new Date('2026-12-10T13:00:00Z');
  const before = (ms: number) => new Date(startsAt.getTime() - ms);
  const DAY = 24 * 60 * 60 * 1000;
  const fresh = { startsAt, lateRescheduledAt: null };
  const used = { startsAt, lateRescheduledAt: new Date('2026-12-08T10:00:00Z') };

  it('24h or more: refund and a normal reschedule', () =>
    expect(customerRights(fresh, before(DAY))).toEqual({ refund: true, reschedule: true, lateReschedule: false }));
  it('less than 24h: no refund, but one late reschedule', () =>
    expect(customerRights(fresh, before(DAY - 1))).toEqual({ refund: false, reschedule: true, lateReschedule: true }));
  it('one millisecond before the start: still one late reschedule', () =>
    expect(customerRights(fresh, before(1))).toEqual({ refund: false, reschedule: true, lateReschedule: true }));
  it.each([0, -1])('at or after the start (%d ms): nothing', (ms) =>
    expect(customerRights(fresh, before(ms))).toEqual({ refund: false, reschedule: false, lateReschedule: false }));
  it('after a late reschedule: no refund and no new reschedule, even far from the date', () => {
    expect(customerRights(used, before(10 * DAY))).toEqual({ refund: false, reschedule: false, lateReschedule: false });
    expect(customerRights(used, before(DAY - 1))).toEqual({ refund: false, reschedule: false, lateReschedule: false });
  });
});

describe('isManageLinkValid', () => {
  const end = new Date('2026-12-10T14:00:00Z');
  const after = (ms: number) => new Date(end.getTime() + ms);
  const DAY = 24 * 60 * 60 * 1000;

  it('accepts before the booking', () => expect(isManageLinkValid(end, after(-30 * DAY))).toBe(true));
  it('accepts exactly 7 days after the end', () => expect(isManageLinkValid(end, after(7 * DAY))).toBe(true));
  it('refuses one millisecond later', () => expect(isManageLinkValid(end, after(7 * DAY + 1))).toBe(false));
});
