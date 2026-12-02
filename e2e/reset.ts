import { createDb } from '../src/db';

const url = process.env.DATABASE_URL ?? '';
if (!url.endsWith('@127.0.0.1:3307/salao_test')) throw new Error('Só apaga o banco de testes');
const db = createDb(url);

await db.$transaction([
  db.rateCounter.deleteMany(),
    db.alert.deleteMany(),
  db.outbox.deleteMany(),
  db.paymentEvent.deleteMany(),
  db.manageToken.deleteMany(),
  db.payment.deleteMany(),
  db.bookingBlock.deleteMany(),
  db.booking.deleteMany(),
  db.timeOff.deleteMany(),
  db.shift.deleteMany(),
  db.professionalService.deleteMany(),
  db.professional.deleteMany(),
  db.service.deleteMany(),
  db.category.deleteMany(),
]);
await db.$disconnect();
