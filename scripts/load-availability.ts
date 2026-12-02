/**
 * Critério 10: consulta de horários com p95 < 500 ms, 10 profissionais e 60 dias de agenda.
 * Preenche o banco de TESTES e mede a página real. Com o site já no ar, apontado para o mesmo banco:
 *   npx tsx scripts/load-availability.ts http://localhost:3200
 */
import { randomUUID } from 'node:crypto';
import { DateTime } from 'luxon';
import { createDb } from '../src/db';

const base = process.argv[2] ?? 'http://localhost:3200';
const db = createDb('mysql://salao:salao_local@127.0.0.1:3307/salao_test');
const REQUESTS = 400;
const PARALLEL = 5;

const category = await db.category.create({ data: { name: `Carga ${randomUUID()}` } });
const service = await db.service.create({
  data: { categoryId: category.id, name: 'Carga', description: '', durationMin: 45, priceCents: 8000 },
});
const today = DateTime.now().setZone('America/Sao_Paulo').startOf('day');
const ids: number[] = [];
for (let p = 0; p < 10; p++) {
  const { id } = await db.professional.create({
    data: {
      name: `Carga ${p}`,
      services: { create: { serviceId: service.id } },
      shifts: { create: [0, 1, 2, 3, 4, 5, 6].map((weekday) => ({ weekday, startMin: 540, endMin: 1140 })) },
    },
  });
  ids.push(id);
  const bookings = Array.from({ length: 60 }, (_, d) => d).flatMap((d) =>
    [9, 10, 11, 14, 15, 16, 17].map((hour) => {
      const startsAt = today.plus({ days: d }).set({ hour }).toJSDate();
      return {
        id: randomUUID(), serviceId: service.id, professionalId: id, status: 'CONFIRMED' as const, startsAt,
        endsAt: new Date(startsAt.getTime() + 45 * 60_000), holdExpiresAt: startsAt, priceCents: 8000, customerName: 'Carga',
        customerPhone: '11999990000', customerEmail: 'carga@example.com', policyVersion: 'v', policyAcceptedAt: startsAt,
      };
    }),
  );
  await db.booking.createMany({ data: bookings });
}
console.log(`Agenda: ${await db.booking.count({ where: { serviceId: service.id } })} agendamentos`);

const times: number[] = [];
let failures = 0;
const visit = async (i: number) => {
  const week = today.plus({ days: (i % 8) * 7 }).toISODate();
  const start = performance.now();
  const response = await fetch(`${base}/agendar/${service.id}?profissional=qualquer&semana=${week}`);
  await response.text();
  if (!response.ok) failures++;
  if (i >= 0) times.push(performance.now() - start);
};
for (let i = 0; i < 20; i++) await visit(-1 - i); // aquecimento
for (let i = 0; i < REQUESTS; i += PARALLEL) await Promise.all(Array.from({ length: PARALLEL }, (_, j) => visit(i + j)));

times.sort((a, b) => a - b);
const percentile = (p: number) => Math.round(times[Math.ceil((times.length * p) / 100) - 1]!);
console.log({ requisicoes: times.length, falhas: failures, p50: percentile(50), p95: percentile(95), p99: percentile(99) });
if (failures > 0 || percentile(95) >= 500) process.exitCode = 1;

await db.booking.deleteMany({ where: { serviceId: service.id } });
await db.shift.deleteMany({ where: { professionalId: { in: ids } } });
await db.professionalService.deleteMany({ where: { serviceId: service.id } });
await db.professional.deleteMany({ where: { id: { in: ids } } });
await db.service.delete({ where: { id: service.id } });
await db.category.delete({ where: { id: category.id } });
await db.$disconnect();

export {};
