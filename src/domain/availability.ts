import { DateTime } from 'luxon';

export const ZONE = 'America/Sao_Paulo';
export const BLOCK_MIN = 15;
const MINUTE_MS = 60_000;
const BLOCK_MS = BLOCK_MIN * MINUTE_MS;
const MIN_NOTICE_MS = 2 * 60 * MINUTE_MS;
const MAX_AHEAD_MS = 60 * 24 * 60 * MINUTE_MS;

/** weekday: 0 = domingo. Minutos contados a partir da meia-noite local. */
export type Shift = { weekday: number; startMin: number; endMin: number };
export type Interval = { start: Date; end: Date };
export type DayInput = { date: string; durationMin: number; shifts: Shift[]; busy: Interval[]; now: Date };

export function isWithinBookingWindow(start: Date, now: Date): boolean {
  const ahead = start.getTime() - now.getTime();
  return ahead >= MIN_NOTICE_MS && ahead <= MAX_AHEAD_MS;
}

export function blocksFor(start: Date, durationMin: number): Date[] {
  if (!Number.isInteger(durationMin) || durationMin <= 0 || durationMin % BLOCK_MIN !== 0) {
    throw new Error('Duração deve ser múltipla de 15 minutos');
  }
  if (start.getTime() % BLOCK_MS !== 0) throw new Error('Início fora da grade de 15 minutos');
  return Array.from({ length: durationMin / BLOCK_MIN }, (_, i) => new Date(start.getTime() + i * BLOCK_MS));
}

export function availableSlots({ date, durationMin, shifts, busy, now }: DayInput): Date[] {
  const day = DateTime.fromISO(date, { zone: ZONE });
  if (!day.isValid) throw new Error('Data inválida');
  const durationMs = durationMin * MINUTE_MS;
  const slots: Date[] = [];

  for (const shift of shifts.filter((s) => s.weekday === day.weekday % 7)) {
    // Converte o fuso uma vez por turno, e não por horário: é a parte cara da consulta.
    const opening = day.set({ hour: Math.floor(shift.startMin / 60), minute: shift.startMin % 60 }).toMillis();
    for (let min = shift.startMin; min + durationMin <= shift.endMin; min += BLOCK_MIN) {
      const start = opening + (min - shift.startMin) * MINUTE_MS;
      const end = start + durationMs;
      const slot = new Date(start);
      if (!isWithinBookingWindow(slot, now)) continue;
      if (busy.every((b) => end <= b.start.getTime() || start >= b.end.getTime())) slots.push(slot);
    }
  }
  return slots;
}

export function pickProfessional(free: { id: number; bookings: number }[]): number | null {
  return [...free].sort((a, b) => a.bookings - b.bookings || a.id - b.id)[0]?.id ?? null;
}
